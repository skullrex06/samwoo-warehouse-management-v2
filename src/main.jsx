import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { FeedbackProvider } from "./components/Feedback.jsx";
import { AuthProvider, useAuth } from "./auth.jsx";
import AuthScreen from "./pages/AuthScreen.jsx";
import "./style.css";

function Root() {
  const { status, user } = useAuth();
  if (status !== "signed-in") return <AuthScreen />;
  // Keyed by user so notifications and UI state never carry over between accounts.
  return (
    <FeedbackProvider key={user.id}>
      <App />
    </FeedbackProvider>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider>
      <Root />
    </AuthProvider>
  </React.StrictMode>
);
