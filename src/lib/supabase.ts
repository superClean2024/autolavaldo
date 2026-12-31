import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Variables de entorno esperadas (archivo .env.local o Cloudflare Pages):
 *   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
 *   VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('tu-proyecto.supabase.co') &&
    !supabaseAnonKey.includes('tu-clave-anon')
);

export const supabaseEnvStatus = {
  hasUrl: Boolean(supabaseUrl),
  hasAnonKey: Boolean(supabaseAnonKey),
  maskedUrl: supabaseUrl
    ? supabaseUrl.replace(/^(https?:\/\/[^.]{4})[^.]*(.*)$/, '$1••••$2')
    : 'No configurada',
  isConfigured: isSupabaseConfigured,
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/**
 * Prueba rápida de conectividad contra Supabase (tabla `services`).
 * Se utiliza desde la sección de Configuración cuando las env vars están definidas.
 */
export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      message: 'Variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY no están configuradas. Ejecutándose en modo demo local.',
    };
  }

  try {
    const { error } = await supabase.from('services').select('id').limit(1);
    if (error) {
      return {
        ok: false,
        message: `Conexión establecida, pero la consulta falló: ${error.message}`,
      };
    }
    return {
      ok: true,
      message: 'Conexión exitosa con Supabase. Esquema detectado correctamente.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Error inesperado al conectar con Supabase.',
    };
  }
}
