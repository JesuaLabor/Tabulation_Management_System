import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Plus, X } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { errorMessage } from '../../utils/download';
import { Button, Card, CardHeader, IconButton, Select, useToast } from '../ui';
import './admin.css';

const keyOf = (rule) => `${rule.type}:${rule.id}`;

// The ordered criteria or rounds that decide between contestants who tie on the total. Rankings,
// reports, PDFs and the projector all apply them; ties they can't settle keep a shared place.
export function TieBreakCard({ rounds, criteria }) {
  const toast = useToast();
  const [saved, setSaved] = useState(null);
  const [rules, setRules] = useState([]);
  const [adding, setAdding] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminAPI
      .getTieBreak()
      .then((res) => {
        if (cancelled) return;
        const list = (res.data.rules || []).map(({ type, id }) => ({ type, id }));
        setSaved(list);
        setRules(list);
      })
      .catch(() => !cancelled && setSaved([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const names = useMemo(() => {
    const map = new Map();
    const roundNames = new Map(rounds.map((r) => [r.id, r.name]));
    rounds.forEach((r) => map.set(`round:${r.id}`, `${r.name} (whole round)`));
    criteria.forEach((c) => map.set(`criterion:${c.id}`, roundNames.has(c.round_id) ? `${c.name} · ${roundNames.get(c.round_id)}` : c.name));
    return map;
  }, [rounds, criteria]);

  const used = new Set(rules.map(keyOf));
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(rules);

  const move = (index, delta) => {
    const next = [...rules];
    const [rule] = next.splice(index, 1);
    next.splice(index + delta, 0, rule);
    setRules(next);
  };

  const add = (value) => {
    if (!value) return;
    const [type, id] = value.split(':');
    setRules([...rules, { type, id }]);
    setAdding('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await adminAPI.updateTieBreak(rules);
      const list = (res.data.rules || []).map(({ type, id }) => ({ type, id }));
      setSaved(list);
      setRules(list);
      toast.success(list.length ? 'Tie-break rules saved. Rankings now use them.' : 'Tie-break rules removed. Tied contestants share a place.');
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not save the tie-break rules.'));
    } finally {
      setSaving(false);
    }
  };

  const options = [...names.entries()].filter(([key]) => !used.has(key));

  return (
    <Card>
      <CardHeader
        icon={ListOrdered}
        title="Tie-break rules"
        description="When two contestants have the same total, the one with more points here ranks higher. Rules are checked in order; a tie they can’t settle stays a shared place."
        actions={
          dirty && (
            <>
              <Button variant="ghost" onClick={() => setRules(saved)} disabled={saving}>Discard</Button>
              <Button variant="primary" onClick={save} loading={saving}>Save rules</Button>
            </>
          )
        }
      />
      {saved === null ? null : (
        <div className="adm-tiebreak">
          {rules.length === 0 ? (
            <p className="adm-muted adm-tiebreak__empty">No rules yet, so tied contestants share a place.</p>
          ) : (
            <ol className="adm-tiebreak__list">
              {rules.map((rule, i) => (
                <li key={keyOf(rule)} className="adm-tiebreak__rule">
                  <span className="adm-tiebreak__step">{i + 1}</span>
                  <span className="adm-tiebreak__name">{names.get(keyOf(rule)) || 'Deleted criterion or round'}</span>
                  <IconButton icon={ArrowUp} label="Move up" size="sm" onClick={() => move(i, -1)} disabled={i === 0} />
                  <IconButton icon={ArrowDown} label="Move down" size="sm" onClick={() => move(i, 1)} disabled={i === rules.length - 1} />
                  <IconButton icon={X} label="Remove rule" size="sm" onClick={() => setRules(rules.filter((_, j) => j !== i))} />
                </li>
              ))}
            </ol>
          )}
          {options.length > 0 && rules.length < 10 && (
            <div className="adm-tiebreak__add">
              <Select value={adding} onChange={(e) => add(e.target.value)} aria-label="Add a tie-break rule">
                <option value="">{rules.length ? 'Then compare…' : 'Compare first…'}</option>
                <optgroup label="Criteria">
                  {options.filter(([key]) => key.startsWith('criterion:')).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </optgroup>
                <optgroup label="Rounds">
                  {options.filter(([key]) => key.startsWith('round:')).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </optgroup>
              </Select>
              <Plus size={16} className="adm-muted" aria-hidden="true" />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
