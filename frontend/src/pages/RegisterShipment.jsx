import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/common/PageHeader';
import { useToast } from '../components/common/Toast';
import ShipmentForm from '../components/shipments/ShipmentForm';
import { usePolling } from '../hooks/usePolling';
import { describeError, devicesApi, shipmentsApi } from '../services/api';

export default function RegisterShipment() {
  const devices = usePolling(devicesApi.list, 0);
  const navigate = useNavigate();
  const notify = useToast();
  const [serverError, setServerError] = useState('');

  // POST /shipments
  const submit = async (payload) => {
    setServerError('');
    try {
      const created = await shipmentsApi.create(payload);
      notify({ type: 'success', title: 'Envío registrado', message: `${created.shipment_id} (${created.product}) quedó en tránsito.` });
      navigate(`/envios/${encodeURIComponent(created.shipment_id)}`);
      return null;
    } catch (e) {
      if (e.response?.status === 409) return { shipment_id: 'Ya existe un envío con este identificador.' };
      const message = describeError(e);
      setServerError(message);
      notify({ type: 'error', title: 'No se registró el envío', message });
      return null;
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Registrar nuevo envío" subtitle="Los campos marcados con * son obligatorios."
        actions={<Link to="/envios" className="btn-secondary">← Volver a envíos</Link>} />
      {devices.error && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">No se pudo cargar la lista de dispositivos: {devices.error}</p>
      )}
      <ShipmentForm devices={devices.data} devicesLoading={devices.loading} onSubmit={submit} serverError={serverError} />
    </div>
  );
}
