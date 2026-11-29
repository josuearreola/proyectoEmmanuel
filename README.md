# Proyecto Parcial 2 — Arquitectura CI/CD, Pruebas Automatizadas y Observabilidad

Sistema web completo en JavaScript (**Login**, **Register** y **CRUD de Usuarios**) con pruebas automatizadas integrales (**Jest** en Backend y **Playwright** en Frontend E2E con workers optimizados), entrega continua condicionada mediante **GitHub Actions** hacia **AWS EC2**, despliegue en **3 contenedores Docker** (Frontend + NGINX Proxy Inverso, Backend Node.js/Express + OpenTelemetry + Colector Host, y OpenObserve) y generador automático de **Reporte Formal Institucional en PDF** con Playwright.

## Estructura del Proyecto

- `backend/`: API REST en Node.js + Express + SQLite (`sql.js`), JWT, bcryptjs, OpenTelemetry OTLP/HTTP (trazas, métricas, logs), formato de endpoints (`T.R.`, `StatusCode`, `API`, `Timestamp CDMX`) y recolector de infraestructura EC2 (RAM, CPU, Ancho de Banda, Temperatura °C).
- `frontend/`: SPA en HTML/CSS/JS (Login, Register, CRUD Users, telemetría en vivo) + configuración **NGINX Proxy Inverso** (`nginx.conf`).
- `tests/backend/`: Suite **Jest** + Supertest con descripciones y reporte desplegado (`jest-html-reporters` + `jest-cdmx-reporter.js`).
- `tests/e2e/`: Suite **Playwright** E2E paralela (4 workers optimizados) con capturas automáticas y reporte desplegado (`playwright-cdmx-reporter.js`).
- `report-generator/`: Generador de **Reporte Formal PDF** con Playwright (Portada UTEQ sin numerar, Índice de Temas, Índice de Figuras e Imágenes, texto justificado y todas las pruebas desplegadas).
- `observability/`: Plantilla de Dashboard JSON y script de aprovisionamiento automático de Dashboard + Alertas en OpenObserve (`setup-openobserve.js`).
- `scripts/notify-openobserve.js`: Emisor de trazabilidad CI/CD hacia el stream `cicd_pipeline` de OpenObserve.
- `.github/workflows/ci-cd.yml`: Pipeline CI/CD completo con bloqueo SSH ante fallos y auto-deploy condicionado en AWS EC2.
- `docker-compose.yml`: Orquestación de los 3 contenedores (`openobserve`, `backend`, `frontend`).

## Ejecución Local

```bash
npm run install:all
npx playwright install chromium
npm run test:all
```

El reporte formal generado queda en `reports/Reporte_Formal_Proyecto_Parcial2.pdf`.

## Despliegue en AWS EC2 (3 Contenedores)

```bash
cp .env.example .env
# Edita .env con tus credenciales e IP pública
docker compose up -d --build
node observability/setup-openobserve.js
```

## Credenciales por Defecto

- **Sistema Web (Admin):** `admin@uteq.edu.mx` / `Admin123!`
- **Sistema Web (Demo):** `usuario@uteq.edu.mx` / `User123!`
- **OpenObserve (`:5080`, org `default`):** `admin@uteq.edu.mx` / `OpenObserve2026!`
