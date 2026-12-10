/*
 * AgroTrack - Nodo IoT ESP32 (SHT31 + GPS NEO-6M + Wi-Fi + HTTPS)
 * Nodo:        AGT-ESP32-001
 * Envío:       ENV-2026-001
 * Responsable: Victor Daniel Sainz Preciado
 *
 * Placa: ESP32 Dev Module (ESP32-WROOM-32). Arduino IDE 2.x + paquete "esp32" de Espressif.
 * Librerías: Adafruit SHT31 Library, TinyGPSPlus (Mikal Hart), ArduinoJson 7.x
 * Monitor serial: 115200 baudios.
 *
 * Conexiones:
 *   SHT31  SDA -> GPIO 21 | SCL -> GPIO 22 | VCC -> 3V3 | GND -> GND
 *   NEO-6M TX  -> GPIO 16 (RX2) | RX -> GPIO 17 (TX2) | VCC según placa | GND -> GND
 *
 * MODO_SIMULADO = 1 genera lecturas y recorrido de prueba sin sensores (por indicación del
 * docente la demostración se hace simulada desde el frontend; este firmware queda listo para
 * el hardware real con MODO_SIMULADO = 0).
 *
 * Seguridad: el token del dispositivo va en el encabezado X-Device-Token, nunca en el JSON.
 * No se desactiva la validación TLS: se usa el certificado raíz Amazon Root CA 1.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <time.h>
#include <Adafruit_SHT31.h>
#include <TinyGPSPlus.h>
#include <ArduinoJson.h>

// ------------------------------------------------------------------ CONFIGURACIÓN DEL NODO
#define MODO_SIMULADO 1

const char* WIFI_SSID     = "TU_RED_WIFI";
const char* WIFI_PASSWORD = "TU_CONTRASENA_WIFI";

const char* API_URL       = "https://API_ID.execute-api.us-east-1.amazonaws.com/prod/telemetry";
const char* DEVICE_TOKEN  = "TOKEN_DEL_DISPOSITIVO";   // se entrega por separado, no se sube al repositorio
const char* DEVICE_ID     = "AGT-ESP32-001";
const char* SHIPMENT_ID   = "ENV-2026-001";

const uint32_t INTERVALO_MS   = 60000;   // envío cada 60 s
const uint8_t  COLA_MAX       = 20;      // mediciones pendientes si no hay red
const uint8_t  SHT31_ADDR     = 0x44;    // 0x44 o 0x45 según el módulo

// Amazon Root CA 1 (certificado raíz de API Gateway)
const char* AMAZON_ROOT_CA1 = R"EOF(
-----BEGIN CERTIFICATE-----
MIIDQTCCAimgAwIBAgITBmyfz5m/jAo54vB4ikPmljZbyjANBgkqhkiG9w0BAQsF
ADA5MQswCQYDVQQGEwJVUzEPMA0GA1UEChMGQW1hem9uMRkwFwYDVQQDExBBbWF6
b24gUm9vdCBDQSAxMB4XDTE1MDUyNjAwMDAwMFoXDTM4MDExNzAwMDAwMFowOTEL
MAkGA1UEBhMCVVMxDzANBgNVBAoTBkFtYXpvbjEZMBcGA1UEAxMQQW1hem9uIFJv
b3QgQ0EgMTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALJ4gHHKeNXj
ca9HgFB0fW7Y14h29Jlo91ghYPl0hAEvrAIthtOgQ3pOsqTQNroBvo3bSMgHFzZM
9O6II8c+6zf1tRn4SWiw3te5djgdYZ6k/oI2peVKVuRF4fn9tBb6dNqcmzU5L/qw
IFAGbHrQgLKm+a/sRxmPUDgH3KKHOVj4utWp+UhnMJbulHheb4mjUcAwhmahRWa6
VOujw5H5SNz/0egwLX0tdHA114gk957EWW67c4cX8jJGKLhD+rcdqsq08p8kDi1L
93FcXmn/6pUCyziKrlA4b9v7LWIbxcceVOF34GfID5yHI9Y/QCB/IIDEgEw+OyQm
jgSubJrIqg0CAwEAAaNCMEAwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AYYwHQYDVR0OBBYEFIQYzIU07LwMlJQuCFmcx7IQTgoIMA0GCSqGSIb3DQEBCwUA
A4IBAQCY8jdaQZChGsV2USggNiMOruYou6r4lK5IpDB/G/wkjUu0yKGX9rbxenDI
U5PMCCjjmCXPI6T53iHTfIUJrU6adTrCC2qJeHZERxhlbI1Bjjt/msv0tadQ1wUs
N+gDS63pYaACbvXy8MWy7Vu33PqUXHeeE6V/Uq2V8viTO96LXFvKWlJbYK8U90vv
o/ufQJVtMVT8QtPHRh8jrdkPSHCa2XV4cdFyQzR1bldZwgJcJmApzyMZFo6IQ6XU
5MsI+yMRQ+hDKXJioaldXgjUkK642M4UwtBV8ob2xJNDd2ZhwLnoQdeXeGADbkpy
rqXRfboQnoZsG4q5WTP468SQvvG5
-----END CERTIFICATE-----
)EOF";

// ------------------------------------------------------------------ OBJETOS
Adafruit_SHT31 sht31;
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);

struct Medicion {
  char timestamp[25];
  char messageId[48];
  float temperatura;
  float humedad;
  bool gpsValido;
  double lat, lon;
  float velocidad;
};

Medicion cola[COLA_MAX];
uint8_t colaInicio = 0, colaCantidad = 0;
uint32_t ultimoEnvio = 0, secuencia = 0;
bool shtListo = false;

// ------------------------------------------------------------------ RECORRIDO SIMULADO
#if MODO_SIMULADO
// Puntos de la ruta (Cihuatlán -> Casimiro Castillo -> Autlán -> El Grullo -> Acatlán de Juárez -> Guadalajara)
const double RUTA[][2] = { {19.2365,-104.5660},{19.6067,-104.4379},{19.7700,-104.3650},{19.8050,-104.2150},{20.4230,-103.5930},{20.6597,-103.3496} };
const uint8_t RUTA_N = sizeof(RUTA) / sizeof(RUTA[0]);
float tempSim = 24.0, humSim = 68.0;
#endif

// ------------------------------------------------------------------ UTILIDADES
void conectarWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("[WiFi] Conectando a %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  uint32_t inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\n[WiFi] Conectado. IP: %s  RSSI: %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  } else {
    Serial.println("\n[WiFi] Sin conexión; se reintentará en el siguiente ciclo");
  }
}

bool sincronizarHora() {
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");   // UTC
  struct tm t;
  for (int i = 0; i < 20; i++) {
    if (getLocalTime(&t, 500) && t.tm_year > 120) return true;
  }
  return false;
}

bool horaUTC(char* out, size_t len) {
  // Prioridad: hora del GPS si es válida; si no, NTP
  if (!MODO_SIMULADO && gps.date.isValid() && gps.time.isValid() && gps.date.year() > 2020) {
    snprintf(out, len, "%04d-%02d-%02dT%02d:%02d:%02dZ", gps.date.year(), gps.date.month(),
             gps.date.day(), gps.time.hour(), gps.time.minute(), gps.time.second());
    return true;
  }
  struct tm t;
  if (!getLocalTime(&t, 100) || t.tm_year < 120) return false;
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &t);
  return true;
}

void leerGPS() {
  while (gpsSerial.available()) gps.encode(gpsSerial.read());
}

bool tomarMedicion(Medicion& m) {
  if (!horaUTC(m.timestamp, sizeof(m.timestamp))) {
    Serial.println("[Hora] Sin hora confiable (GPS/NTP); se omite la medición");
    return false;
  }
  snprintf(m.messageId, sizeof(m.messageId), "%s-%s-%lu", DEVICE_ID, m.timestamp, (unsigned long)secuencia++);

#if MODO_SIMULADO
  tempSim += random(-6, 7) / 10.0;  humSim += random(-15, 16) / 10.0;
  tempSim = constrain(tempSim, 18.0, 34.0); humSim = constrain(humSim, 45.0, 90.0);
  m.temperatura = tempSim; m.humedad = humSim;
  uint8_t i = (secuencia / 5) % (RUTA_N - 1);
  float f = (secuencia % 5) / 5.0;
  m.gpsValido = true;
  m.lat = RUTA[i][0] + (RUTA[i + 1][0] - RUTA[i][0]) * f;
  m.lon = RUTA[i][1] + (RUTA[i + 1][1] - RUTA[i][1]) * f;
  m.velocidad = 40 + random(0, 400) / 10.0;
#else
  float t = sht31.readTemperature();
  float h = sht31.readHumidity();
  if (isnan(t) || isnan(h)) {
    Serial.println("[SHT31] Lectura inválida");
    return false;
  }
  m.temperatura = t; m.humedad = h;
  m.gpsValido = gps.location.isValid() && gps.location.age() < 5000;
  m.lat = gps.location.lat(); m.lon = gps.location.lng();
  m.velocidad = gps.speed.isValid() ? gps.speed.kmph() : 0;
#endif
  Serial.printf("[Medición] %s  T=%.2f °C  HR=%.1f %%  GPS=%s  lat=%.5f lon=%.5f  v=%.1f km/h\n",
                m.timestamp, m.temperatura, m.humedad, m.gpsValido ? "OK" : "SIN FIX",
                m.lat, m.lon, m.velocidad);
  return true;
}

void encolar(const Medicion& m) {
  uint8_t pos = (colaInicio + colaCantidad) % COLA_MAX;
  if (colaCantidad == COLA_MAX) {           // cola llena: se descarta la más antigua
    colaInicio = (colaInicio + 1) % COLA_MAX;
    colaCantidad--;
    Serial.println("[Cola] Llena: se descarta la medición más antigua");
  }
  cola[pos] = m;
  colaCantidad++;
}

// Devuelve true si el servidor aceptó (201) o ya la tenía (200 duplicado) o la rechazó por datos (4xx):
// en esos casos no tiene sentido reintentar. false = error de red o 5xx -> se reintenta.
bool enviar(const Medicion& m) {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["shipment_id"] = SHIPMENT_ID;
  doc["message_id"] = m.messageId;
  doc["timestamp"] = m.timestamp;
  doc["temperature_c"] = serialized(String(m.temperatura, 2));
  doc["humidity_pct"] = serialized(String(m.humedad, 1));
  doc["gps_valid"] = m.gpsValido;
  if (m.gpsValido) {                         // sin fix no se envían coordenadas ficticias
    doc["latitude"] = serialized(String(m.lat, 6));
    doc["longitude"] = serialized(String(m.lon, 6));
    doc["speed_kmh"] = serialized(String(m.velocidad, 1));
  }
  String cuerpo;
  serializeJson(doc, cuerpo);

  WiFiClientSecure cliente;
  cliente.setCACert(AMAZON_ROOT_CA1);
  HTTPClient http;
  http.setTimeout(10000);
  if (!http.begin(cliente, API_URL)) {
    Serial.println("[HTTP] No se pudo iniciar la conexión");
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", DEVICE_TOKEN);
  int codigo = http.POST(cuerpo);
  String respuesta = codigo > 0 ? http.getString() : http.errorToString(codigo);
  http.end();

  Serial.printf("[HTTP] POST %s -> %d %s\n", m.messageId, codigo, respuesta.c_str());
  if (codigo == 201 || codigo == 200) return true;
  if (codigo >= 400 && codigo < 500) {
    Serial.println("[HTTP] Rechazada por el servidor (revisar token/datos); no se reintenta");
    return true;
  }
  return false;
}

void vaciarCola() {
  while (colaCantidad > 0 && WiFi.status() == WL_CONNECTED) {
    if (!enviar(cola[colaInicio])) break;
    colaInicio = (colaInicio + 1) % COLA_MAX;
    colaCantidad--;
  }
  if (colaCantidad) Serial.printf("[Cola] %u medición(es) pendiente(s)\n", colaCantidad);
}

// ------------------------------------------------------------------ SETUP / LOOP
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.printf("\n=== AgroTrack nodo %s (envío %s) ===\n", DEVICE_ID, SHIPMENT_ID);

#if !MODO_SIMULADO
  Wire.begin(21, 22);
  shtListo = sht31.begin(SHT31_ADDR);
  Serial.println(shtListo ? "[SHT31] Listo" : "[SHT31] No responde: revisar dirección I2C y cableado");
  gpsSerial.begin(9600, SERIAL_8N1, 16, 17);
#else
  randomSeed(esp_random());
  Serial.println("[Modo] SIMULADO: lecturas y recorrido de prueba");
#endif

  conectarWiFi();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println(sincronizarHora() ? "[NTP] Hora UTC sincronizada" : "[NTP] No se pudo sincronizar");
  }
  ultimoEnvio = millis() - INTERVALO_MS;     // primera medición inmediata
}

void loop() {
  leerGPS();                                  // lectura continua para no perder tramas NMEA

  if (millis() - ultimoEnvio >= INTERVALO_MS) {
    ultimoEnvio = millis();
    conectarWiFi();
    Medicion m;
    if (tomarMedicion(m)) encolar(m);
    if (WiFi.status() == WL_CONNECTED) {
      vaciarCola();
    } else {
      Serial.printf("[WiFi] Desconectado; %u medición(es) en cola\n", colaCantidad);
    }
  }
}
