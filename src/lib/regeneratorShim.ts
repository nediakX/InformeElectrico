// exceljs 3.x trae un parche de regenerator-runtime que hace:
//   try { regeneratorRuntime = r } catch { Function("r", "regeneratorRuntime = r")(r) }
// En un módulo ES (modo estricto) esa asignación falla si la variable global no existe, y entonces se
// ejecuta Function(...), que la política de seguridad del sitio (sin 'unsafe-eval') bloquea:
// "Evaluating a string as JavaScript violates the following Content Security Policy directive".
// Declarar la propiedad global de antemano evita ese camino sin tener que permitir 'unsafe-eval'.
// Este archivo debe importarse ANTES que 'exceljs'.
const g = globalThis as unknown as { regeneratorRuntime?: unknown };
if (!('regeneratorRuntime' in g)) g.regeneratorRuntime = undefined;

export {};
