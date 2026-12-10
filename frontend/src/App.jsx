import { RouterProvider } from 'react-router-dom';
import { ToastProvider } from './components/common/Toast';
import { router } from './router';

// Componente raíz: proveedor de notificaciones (Toast) y enrutamiento de la SPA
export default function App() {
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
