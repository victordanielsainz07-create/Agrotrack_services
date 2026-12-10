import { createBrowserRouter } from 'react-router-dom';
import Layout from '../components/common/Layout';
import Home from '../pages/Home';
import NotFound from '../pages/NotFound';
import RegisterShipment from '../pages/RegisterShipment';
import ShipmentDetail from '../pages/ShipmentDetail';
import Shipments from '../pages/Shipments';
import Simulator from '../pages/Simulator';

// Rutas de la SPA (CloudFront devuelve index.html para que React Router las resuelva)
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'envios', element: <Shipments /> },
      { path: 'envios/nuevo', element: <RegisterShipment /> },
      { path: 'envios/:id', element: <ShipmentDetail /> },
      { path: 'simulador', element: <Simulator /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
