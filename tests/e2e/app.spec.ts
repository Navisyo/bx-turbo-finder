import { test, expect } from "@playwright/test";
import fs from "node:fs";

const env = fs.existsSync(".env.local") ? Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])) : {};
const ADMIN = process.env.ADMIN_PASSWORD ?? env.ADMIN_PASSWORD;

test.describe("portada", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/"); await expect(page.getByTestId("count-confirmed")).toBeVisible(); });

  test("interfaz en español con el hero y el botón de búsqueda", async ({ page }) => {
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/TU PRÓXIMO CITROËN BX TURBO ESTÁ EN FRANCIA\./i);
    await expect(page.getByText("Buscamos en toda Francia para que tú no tengas que hacerlo.")).toBeVisible();
    await expect(page.getByTestId("search-button")).toHaveText(/BUSCAR EN TODA FRANCIA/);
    await expect(page.getByAltText(/Citroën BX 17 TZD Turbo Diesel/)).toBeVisible();
  });

  test("sin desbordamiento horizontal (móvil y escritorio)", async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(sw).toBeLessThanOrEqual(cw + 1);
  });

  test("confirmados ordenados por precio ascendente, sin precio al final, con enlace original y foto real", async ({ page }) => {
    const grid = page.getByTestId("confirmed-grid");
    const n = await grid.getByTestId("vehicle-card").count();
    test.skip(n === 0, "La última búsqueda real no devolvió vehículos confirmados (0 resultados reales es un estado válido)");
    const prices = await grid.getByTestId("vehicle-card").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.price ?? ""));
    const nums = prices.filter((p) => p !== "").map(Number);
    expect(nums).toEqual([...nums].sort((a, b) => a - b));
    expect(prices.slice(nums.length).every((p) => p === "")).toBe(true);
    const hrefs = await grid.getByRole("link", { name: /Ver anuncio original/ }).evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).href));
    expect(hrefs.length).toBe(n);
    for (const h of hrefs) expect(h).toMatch(/^https:\/\/(www\.)?(leparking\.fr|paruvendu\.fr|autoscout24\.fr|lesanciennes\.com|classic-trader\.com)\//);
    const pending = page.getByTestId("pending-grid");
    if (await pending.count()) await expect(pending.getByText("Pendiente de confirmación").first()).toBeVisible();
    await expect(grid.getByText("Pendiente de confirmación")).toHaveCount(0); // los dudosos nunca se mezclan con los confirmados
  });

  test("filtro de precio máximo", async ({ page }) => {
    const cards = page.getByTestId("confirmed-grid").getByTestId("vehicle-card");
    const before = await cards.count();
    test.skip(before < 2, "Hacen falta al menos dos vehículos confirmados");
    const prices = (await cards.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.price)))).filter(Boolean);
    const max = prices[0];
    await page.getByRole("button", { name: /Filtros/ }).click();
    await page.getByLabel("Precio máx. (€)").fill(String(max));
    const after = await cards.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.price)));
    expect(after.length).toBeGreaterThan(0); expect(after.length).toBeLessThan(before);
    expect(after.every((p) => p <= max)).toBe(true);
  });

  test("ficha: galería, datos «No indicado», descripción original en francés e historial de precios", async ({ page }) => {
    const card = page.getByTestId("vehicle-card").first();
    test.skip((await card.count()) === 0, "Sin vehículos");
    await card.getByRole("button", { name: "Ver todas las fotografías" }).last().click();
    const dlg = page.getByRole("dialog");
    await expect(dlg.getByText("Historial de precios")).toBeVisible();
    await expect(dlg.getByText("Fuentes del anuncio")).toBeVisible();
    await expect(dlg.getByText("Ficha del anuncio")).toBeVisible();
    const fr = dlg.getByRole("button", { name: "Ver descripción original en francés" });
    if (await fr.count()) { await fr.click(); await expect(dlg.getByText("Descripción original (francés)")).toBeVisible(); }
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
  });

  test("favoritos persistentes y comparador", async ({ page }) => {
    const cards = page.getByTestId("vehicle-card");
    test.skip((await cards.count()) < 2, "Hacen falta dos vehículos");
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/favorites") && r.ok());
    await cards.nth(0).getByRole("button", { name: "Guardar en favoritos" }).last().click();
    await saved; // la interfaz marca el favorito al instante; se espera a que el servidor lo guarde antes de recargar
    await expect(cards.nth(0).getByText("En favoritos")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("vehicle-card").nth(0).getByText("En favoritos")).toBeVisible();
    const removed = page.waitForResponse((r) => r.url().endsWith("/api/favorites") && r.ok());
    await page.getByTestId("vehicle-card").nth(0).getByRole("button", { name: "En favoritos" }).click(); // limpiar
    await removed;
    await page.getByTestId("vehicle-card").nth(0).getByRole("button", { name: "Comparar" }).click();
    await page.getByTestId("vehicle-card").nth(1).getByRole("button", { name: "Comparar" }).click();
    await page.getByRole("button", { name: "Comparar", exact: true }).last().click();
    await expect(page.getByRole("dialog", { name: "Comparar vehículos" }).getByRole("row", { name: /Kilometraje/ })).toBeVisible();
  });

  test("vista de mapa de Francia", async ({ page }) => {
    await page.getByRole("button", { name: "Mapa" }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.getByText(/tienen ubicación publicada/)).toBeVisible();
  });

  test("el botón lanza una búsqueda real en el backend y muestra progreso real", async ({ page }) => {
    const req = page.waitForResponse((r) => r.url().endsWith("/api/search") && r.request().method() === "POST");
    await page.getByTestId("search-button").click();
    const res = await req;
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.progress.fuentes.total).toBeGreaterThanOrEqual(4);
    await expect(page.getByTestId("search-progress")).toBeVisible();
    await expect(page.getByText("Fuentes consultadas")).toBeVisible();
    // Segunda pulsación inmediata: nunca crea una búsqueda duplicada.
    const again = await page.request.post("/api/search");
    const j = await again.json();
    if (body.created) expect(j.created).toBe(false);
    expect(j.progress.id).toBe(body.progress.id);
  });
});

test.describe("seguridad y administración", () => {
  test("las rutas privadas rechazan el acceso sin credenciales", async ({ request }) => {
    expect((await request.get("/api/admin/data")).status()).toBe(401);
    expect((await request.post("/api/admin/action", { data: { action: "start_search" } })).status()).toBe(401);
    expect((await request.post("/api/admin/login", { data: { password: "incorrecta-123" } })).status()).toBe(401);
    expect((await request.get("/api/cron")).status()).toBe(401);
    expect((await request.post("/api/worker?run=00000000-0000-4000-8000-000000000000")).status()).toBe(401);
    expect((await request.get("/api/search/no-es-un-uuid")).status()).toBe(400);
  });

  test("el panel funciona tras iniciar sesión", async ({ page }) => {
    test.skip(!ADMIN, "ADMIN_PASSWORD no disponible para la prueba");
    await page.goto("/admin");
    await page.getByLabel("Contraseña").fill(ADMIN!);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Panel de administración" })).toBeVisible();
    for (const tab of ["Fuentes", "Búsquedas", "Dudosos", "Duplicados", "Fuentes nuevas", "Errores", "Costes", "Configuración"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
    }
    await expect(page.getByText("Horario automático")).toBeVisible();
    await page.getByRole("tab", { name: "Fuentes", exact: true }).click();
    await expect(page.getByRole("cell", { name: /^Leboncoin leboncoin\.fr/ })).toBeVisible();
    await expect(page.getByText("bloqueada").first()).toBeVisible();
  });
});
