# AquaBrillo — Gestión de Autolavado (POS, Fidelización y Métricas)

Aplicación web completa y responsive (mobile-first) construida con **React, Vite, TypeScript, Tailwind CSS y Lucide Icons**, lista para conectarse a **Supabase** y desplegarse como sitio estático en **Cloudflare Pages**.

## Características incluidas

1. **Registro Rápido (POS)**:
   - Placa auto-formateada en mayúsculas con detección automática de clientes frecuentes y prellenado.
   - Tipo de vehículo (`Automóvil`, `Camioneta/SUV`, `Moto`) con tarifas dinámicas por categoría.
   - Selector de servicios/combos con precios editables para Administrador.
   - Métodos de pago (`Efectivo`, `Transferencia`, `Tarjeta`) y aplicación de cupones o premios de fidelidad.
   - Tablero en tiempo real con transición de estado en un clic: **En espera → Lavando → Listo → Entregado**.
   - Botón directo a **WhatsApp (`wa.me`)** en cada orden **Listo** con mensaje prellenado y total a pagar.

2. **Fidelización y Promociones**:
   - Contador automático de visitas pagadas por placa (al llegar a **5 lavados**, el **6.º lavado básico es GRATIS** o descuento configurable).
   - Generador de cupones por porcentaje (`%`) o monto fijo, con fecha de expiración, mínimo de compra y límite de usos.

3. **Dashboard de Métricas (Administrador)**:
   - Tarjetas KPI: ingresos de hoy, semana, mes, vehículos atendidos y ticket promedio.
   - Gráficas interactivas: servicios más vendidos, distribución por método de pago y horas de mayor flujo.
   - Filtro por fecha y botón de **Exportación a CSV (UTF-8 con BOM para Excel)**.

4. **Roles y Configuración**:
   - Selector de rol simulado (**Operador** vs **Administrador**) con matriz de permisos clara.
   - Catálogo de precios editable, configuración de moneda, plantilla de WhatsApp con vista previa y botón para restaurar datos de prueba.
   - Cliente Supabase listo en `src/lib/supabase.ts` + esquema SQL completo con políticas RLS en `supabase/schema.sql`.

## Desarrollo local

```bash
npm install
npm run dev
```

Compilar para producción:

```bash
npm run build
```

## Conectar Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Abre el **SQL Editor** y ejecuta el contenido de `supabase/schema.sql`.
3. Copia `.env.example` a `.env.local` y agrega tus credenciales:
   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
   ```
4. Desde **Roles y Configuración**, pulsa **Probar conexión** para validar el esquema.

> Sin variables de entorno, la app funciona al 100% en **Modo Demo Local** usando `localStorage` y datos de prueba realistas.

## Desplegar en Cloudflare Pages

1. Sube este repositorio a GitHub/GitLab.
2. En **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
3. Configuración de build:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. (Opcional) En **Settings → Environment Variables**, agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
5. El archivo `public/_redirects` ya está incluido para soporte de rutas SPA.
