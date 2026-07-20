#!/bin/bash
# Linux/Mac script to start Firebase Emulator Suite with seed data

echo "Starting Firebase Emulator Suite..."
echo "Project: demo-stu-driver-mobile"
echo ""

# Start emulators with seed data import/export
npx -y firebase-tools@latest emulators:start --project=demo-stu-driver-mobile \
  --import=emulators/seed-data \
  --export-on-exit=emulators/seed-data