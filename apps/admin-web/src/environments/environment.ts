export const environment = {
  production: false,
  appEnv: 'development',
  authBypass: false,
  // true cuando createUserAccount esté desplegada (requiere plan Blaze).
  serverAccountManagement: false,
  companyName: 'STU',
  companySubName: 'Panel Administrativo',
  backEndGTU_AssignDriver: 'http://localhost:3000',
  backEndGTU_Login: 'http://localhost:3000',
  backEndGTU_ResetPasswordRequest: 'http://localhost:3000',
  backEndGTU_ChangePassword: 'http://localhost:3000',
  backEndGTU_RouteStop: 'http://localhost:3000',
  backEndGTU_Users: 'http://localhost:3000',
  firebase: {
    apiKey: 'AIzaSyAuXgP7H_mM11gWBqGu1TSivtADHtFSC5k',
    authDomain: 'stu-calima.firebaseapp.com',
    projectId: 'stu-calima',
    storageBucket: 'stu-calima.firebasestorage.app',
    messagingSenderId: '334031507348',
    appId: '1:334031507348:web:aadc8cb1cdaef624a14981',
  },
};