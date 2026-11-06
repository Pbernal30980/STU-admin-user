export const environment = {
  production: true,
  appEnv: 'production',
  authBypass: false,
  // true cuando createUserAccount esté desplegada (requiere plan Blaze).
  serverAccountManagement: false,
  companyName: 'STU',
  companySubName: 'Panel Administrativo',
  backEndGTU_AssignDriver: 'https://your-production-api.example.com',
  backEndGTU_Login: 'https://your-production-api.example.com',
  backEndGTU_ResetPasswordRequest: 'https://your-production-api.example.com',
  backEndGTU_ChangePassword: 'https://your-production-api.example.com',
  backEndGTU_RouteStop: 'https://your-production-api.example.com',
  backEndGTU_Users: 'https://your-production-api.example.com',
  firebase: {
    apiKey: 'AIzaSyAuXgP7H_mM11gWBqGu1TSivtADHtFSC5k',
    authDomain: 'stu-calima.firebaseapp.com',
    projectId: 'stu-calima',
    storageBucket: 'stu-calima.firebasestorage.app',
    messagingSenderId: '334031507348',
    appId: '1:334031507348:web:aadc8cb1cdaef624a14981',
  },
};
