
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

const Auth = React.lazy(() => import("./Auth.jsx"));

const pagina = window.location.pathname;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {pagina === "/auth-test" ? (
      <React.Suspense fallback={<p>A carregar...</p>}>
        <Auth />
      </React.Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
