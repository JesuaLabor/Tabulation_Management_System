#!/bin/bash
# Clears event data from the MongoDB database, after saving a backup you can restore from the
# admin console (Backup & restore).
#
#   ./clear_db.sh                  start a new event: contestants, judges, rounds, criteria, cuts,
#                                  scores, awards and settings (branding, events and the audit
#                                  trail stay; this is what "Start a new event" does in the app)
#   ./clear_db.sh --scores         only the scores
#   ./clear_db.sh --all            everything, including branding, events and the audit trail
#   ./clear_db.sh --dry-run        show what would be cleared, change nothing
#   ./clear_db.sh --db NAME        another database (default: $DB_NAME, else pageant_tabulation)
#   ./clear_db.sh --yes            skip the question; refused for the real event database
#
# Environment: MONGO_URI (default mongodb://localhost:27017), DB_NAME, BACKUP_DIR (default backups).

cd "$(dirname "$0")" || exit 1

REAL_DB="pageant_tabulation"
MODE=event
DB="${DB_NAME:-$REAL_DB}"
URI="${MONGO_URI:-mongodb://localhost:27017}"
BACKUP_DIR="${BACKUP_DIR:-backups}"
ASSUME_YES=0
DRY_RUN=0

usage() { sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --scores) MODE=scores ;;
        --event) MODE=event ;;
        --all) MODE=all ;;
        --dry-run) DRY_RUN=1 ;;
        --yes) ASSUME_YES=1 ;;
        --db)
            shift
            DB="${1:-}"
            ;;
        -h | --help) usage; exit 0 ;;
        *) echo "Unknown option: $1"; echo; usage; exit 1 ;;
    esac
    shift
done

if ! [[ "$DB" =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "Database name '$DB' is not valid (letters, digits, _ and - only)."
    exit 1
fi
if ! command -v mongosh >/dev/null 2>&1; then
    echo "Missing 'mongosh' (the MongoDB shell). Install it, then run this script again."
    exit 1
fi

# Everything that makes up an event; the backup always covers all of it.
ALL_COLLECTIONS=(branding events settings cuts rounds criteria contestants judges scores awards audit_logs)
case "$MODE" in
    scores) CLEAR=(scores) ;;
    event) CLEAR=(contestants judges rounds criteria cuts scores awards settings) ;;
    all) CLEAR=("${ALL_COLLECTIONS[@]}") ;;
esac

# A JSON array of names for the shell scripts below.
json_list() { local out="" n; for n in "$@"; do out+="\"$n\","; done; echo "[${out%,}]"; }
ALL_JSON=$(json_list "${ALL_COLLECTIONS[@]}")
CLEAR_JSON=$(json_list "${CLEAR[@]}")

mongo() { mongosh "$URI" --quiet --eval "$1"; }

if ! mongo 'db.runCommand({ ping: 1 }).ok' >/dev/null 2>&1; then
    echo "Cannot reach MongoDB at $URI. Start it first (./start_local.sh starts it)."
    exit 1
fi

COUNTS=$(mongo "const d = db.getSiblingDB('$DB'); for (const n of $CLEAR_JSON) print(n + '\t' + d.getCollection(n).countDocuments({}))") || {
    echo "Could not read the database."
    exit 1
}
TOTAL=$(echo "$COUNTS" | awk -F'\t' '{ sum += $2 } END { print sum + 0 }')

echo "Database:  $DB   ($URI)"
case "$MODE" in
    scores) echo "Clearing:  scores only" ;;
    event) echo "Clearing:  the event (branding, events and the audit trail stay)" ;;
    all) echo "Clearing:  EVERYTHING, including branding, events and the audit trail" ;;
esac
echo
echo "$COUNTS" | awk -F'\t' '{ printf "  %-12s %s\n", $1, $2 }'
echo "  ------------"
echo "  total        $TOTAL"
echo

if [ "$TOTAL" -eq 0 ]; then
    echo "Nothing to clear."
    exit 0
fi
if [ "$DRY_RUN" -eq 1 ]; then
    echo "Dry run: nothing was changed."
    exit 0
fi

if pgrep -f tabulation-api >/dev/null 2>&1; then
    echo "Note: the API is running. Judges and screens that are open will show an empty event."
    echo
fi

# Ask for the database name, so a wrong command can't wipe the real event by accident.
if [ "$ASSUME_YES" -eq 1 ] && [ "$DB" != "$REAL_DB" ]; then
    :
else
    if [ "$ASSUME_YES" -eq 1 ]; then
        echo "--yes is not accepted for the real event database ($REAL_DB)."
    fi
    printf "This cannot be undone except from the backup. Type the database name (%s) to continue: " "$DB"
    read -r answer
    if [ "$answer" != "$DB" ]; then
        echo "Not confirmed. Nothing was changed."
        exit 1
    fi
fi

# Save a backup first, in the same format as Backup & restore in the admin console. If it can't
# be written and checked, nothing is cleared.
mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/before-clear-$(date +%Y%m%d-%H%M%S).json"
(
    umask 077
    mongo "const d = db.getSiblingDB('$DB');
        const out = { format: 'tabulation-backup', version: 1, created_at: new Date().toISOString(), collections: {} };
        for (const n of $ALL_JSON) out.collections[n] = d.getCollection(n).find().toArray().map((x) => EJSON.serialize(x, { relaxed: false }));
        print(JSON.stringify(out))" >"$BACKUP_FILE"
) || { echo "Backup failed. Nothing was cleared."; rm -f "$BACKUP_FILE"; exit 1; }

# The backup must parse and hold as many records as the database does.
EXPECTED=$(mongo "const d = db.getSiblingDB('$DB'); let t = 0; for (const n of $ALL_JSON) t += d.getCollection(n).countDocuments({}); print(t)")
SAVED=$(python3 -c '
import json, sys
f = json.load(open(sys.argv[1]))
assert f["format"] == "tabulation-backup"
print(sum(len(v) for v in f["collections"].values()))' "$BACKUP_FILE" 2>/dev/null)
if [ -z "$SAVED" ] || [ "$SAVED" != "$EXPECTED" ]; then
    echo "The backup could not be checked ($SAVED saved, $EXPECTED expected). Nothing was cleared."
    exit 1
fi
echo "Backup saved: $BACKUP_FILE ($SAVED records)"

RESULT=$(mongo "const d = db.getSiblingDB('$DB');
    for (const n of $CLEAR_JSON) print(n + '\t' + d.getCollection(n).deleteMany({}).deletedCount);
    // A winner reveal in progress refers to standings that no longer exist.
    if ('$MODE' === 'scores') { d.settings.updateOne({ _id: 'projector' }, { \$set: { revealed: 0 } }); }
    undefined") || {
    echo "Clearing failed part-way. Restore from $BACKUP_FILE if anything looks wrong."
    exit 1
}
echo
echo "Cleared:"
echo "$RESULT" | awk -F'\t' '{ printf "  %-12s %s\n", $1, $2 }'
echo
echo "To undo: admin console > Backup & restore > Restore, and choose $BACKUP_FILE"
