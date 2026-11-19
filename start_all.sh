#!/bin/bash

port_in_use() {
    (echo >"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}

# 1. Start MongoDB if not listening on port 27017
if ! port_in_use 27017; then
    echo "Starting MongoDB on port 27017..."
    mkdir -p data/db
    mongod --dbpath ./data/db --logpath ./mongod_manual.log --fork
    for i in {1..10}; do
        if port_in_use 27017; then
            break
        fi
        sleep 0.5
    done
else
    echo "MongoDB is already running on port 27017."
fi

# 2. Run the local start script for Backend and Frontend
./start_local.sh
