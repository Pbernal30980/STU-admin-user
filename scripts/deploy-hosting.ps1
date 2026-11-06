$ErrorActionPreference = 'Stop'

Write-Host 'Building production web apps...'
npm run build:prod

Write-Host 'Deploying Firebase Hosting targets...'
npx -y firebase-tools@latest deploy --only hosting
