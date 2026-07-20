# Windows PowerShell script to start Firebase Emulator Suite with seed data

Write-Host "Starting Firebase Emulator Suite..." -ForegroundColor Cyan
Write-Host "Project: demo-stu-driver-mobile" -ForegroundColor Cyan
Write-Host ""

# Import seed data and export on exit
$seedPath = "emulators/seed-data"
$importArgs = @(
  "emulators:start",
  "--project=demo-stu-driver-mobile",
  "--import=$seedPath",
  "--export-on-exit=$seedPath"
)

npx -y firebase-tools@latest $importArgs