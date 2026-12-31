/* ==========================================================================
   SecondServe Global Application, Google OAuth, EmailJS & Firebase Config
   ========================================================================== */

const APP_CONFIG = {
  APP_NAME: 'SecondServe',
  ADMIN_EMAIL: 'poo361583@gmail.com',
  // The server that serves this website also serves the API. The local preview on port 5500 uses a local server.
  API_BASE_URL: ['5500', '5501'].includes(window.location.port) ? 'http://localhost:8080/api' : '/api',
  DEMO_MODE: false,
  GOOGLE_CLIENT_ID: '702125022404-vsfo7ech2em2pkg9lvjbgkqtnelsrmko.apps.googleusercontent.com',
  EMAILJS: {
    PUBLIC_KEY: 'JsG30h-oG9d09mZmveXqN',
    SERVICE_ID: 'service_lygd1jo',
    TEMPLATE_ID: 'template_lzdv04b'
  },
  STORAGE_KEYS: {
    TOKEN: 'secondserve_token',
    BACKEND_TOKEN: 'secondserve_backend_token',
    USER: 'secondserve_user',
    ROLE_SESSION_PREFIX: 'secondserve_session_',
    ACTIVE_ROLE: 'secondserve_active_role',
    DB_STATE: 'secondserve_db_state'
  }
};

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBzZbaUKemQk-AyZlUF1GNqEAwtHg0KRQU",
  authDomain: "secondservice-df84e.firebaseapp.com",
  databaseURL: "https://secondservice-df84e-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "secondservice-df84e",
  storageBucket: "secondservice-df84e.firebasestorage.app",
  messagingSenderId: "249770508436",
  appId: "1:249770508436:web:ff0638b1e81a602cba7481",
  measurementId: "G-07F34CWXFH"
};