export const environment = {
  production: false,
  appEnv: 'staging',
  authBypass: false,
  // true cuando createUserAccount esté desplegada (requiere plan Blaze).
  serverAccountManagement: false,
  companyName: 'STU',
  companySubName: 'Panel Administrativo',
  backEndGTU_AssignDriver: 'https://your-staging-api.example.com',
  backEndGTU_Login: 'https://your-staging-api.example.com',
  backEndGTU_ResetPasswordRequest: 'https://your-staging-api.example.com',
  backEndGTU_ChangePassword: 'https://your-staging-api.example.com',
  backEndGTU_RouteStop: 'https://your-staging-api.example.com',
  backEndGTU_Users: 'https://your-staging-api.example.com',
  firebase: {
    apiKey: 'YOUR_STAGING_API_KEY',
    authDomain: 'YOUR_STAGING_PROJECT.firebaseapp.com',
    projectId: 'YOUR_STAGING_PROJECT',
    storageBucket: 'YOUR_STAGING_PROJECT.firebasestorage.app',
    messagingSenderId: 'YOUR_STAGING_MESSAGING_SENDER_ID',
    appId: 'YOUR_STAGING_APP_ID',
  },
};
