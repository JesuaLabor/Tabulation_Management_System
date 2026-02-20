#!/bin/bash

# 1. Start MongoDB if not running
if ! pgrep -x "mongod" > /dev/null
then
    echo "Starting MongoDB..."
    mkdir -p data/db
    # Using --fork to run in background, logging to file
    mongod --dbpath ./data/db --logpath ./mongod_manual.log --fork
else
    echo "MongoDB is already running."
fi

# Wait a moment for Mongo to be ready
sleep 2

# 2. Run the local start script for Backend and Frontend
./start_local.sh
