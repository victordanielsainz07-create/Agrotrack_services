import Field from './Field';

// Rangos de tolerancia: temperatura y humedad relativa mínimas y máximas
export default function LimitsFields({ values, errors, onChange }) {
  const input = (key, label, unit, step) => (
    <Field id={key} label={`${label} (${unit})`} error={errors[key]} required>
      <input
        id={key}
        type="number"
        inputMode="decimal"
        step={step}
        className={`input ${errors[key] ? 'input-error' : ''}`}
        value={values[key]}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
        onChange={(e) => onChange(key, e.target.value)}
      />
    </Field>
  );
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="sr-only">Rangos de tolerancia</legend>
      {input('temp_min_c', 'Temperatura mínima', '°C', '0.5')}
      {input('temp_max_c', 'Temperatura máxima', '°C', '0.5')}
      {input('hum_min_pct', 'Humedad relativa mínima', '%', '1')}
      {input('hum_max_pct', 'Humedad relativa máxima', '%', '1')}
    </fieldset>
  );
}
