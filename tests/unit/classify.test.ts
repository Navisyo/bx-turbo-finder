import { describe, it, expect } from "vitest";
import { classifyByRules } from "@/lib/engine/classify";

const c = (title: string, extra: Record<string, unknown> = {}) => classifyByRules({ title, make: "Citroën", model: "BX", ...extra }).classification;

describe("clasificación determinista del BX Turbo Diesel", () => {
  it("confirma las denominaciones Turbo Diesel", () => {
    for (const t of ["Citroën BX Tbo D Ourane 1993", "CITROËN BX TZD TURBO 1992 - CLIM", "BX GTD TURBO DIESEL", "CITROEN BX TRD TURBO", "CITROËN BX TURBO D 1 ÈRE MAIN", "Citroën BX turbodiesel", "CITROEN BX OURANE TD", "CITROËN BX OURANE 1.8 TURBO DIESEL"]) {
      expect(c(t, { fuel: "Diesel" }), t).toBe("confirmado");
    }
  });
  it("confirma por descripción y por potencia de 90 ch", () => {
    expect(c("Citroen BX de 1990 à vendre", { description: "Vends BX turbo diesel, CT ok", fuel: "Diesel" })).toBe("confirmado");
    expect(c("Citroën BX", { fuel: "Diesel", powerHp: 90 })).toBe("confirmado");
  });
  it("no confunde un diésel atmosférico con un Turbo D", () => {
    expect(c("CITROËN BX 19 RD", { fuel: "Diesel" })).toBe("no_relevante");
    expect(c("CITROEN BX IMAGE 1.9D", { fuel: "Diesel" })).toBe("no_relevante");
    expect(c("Citroën BX", { fuel: "Diesel", powerHp: 72 })).toBe("no_relevante");
  });
  it("deja en «pendiente» lo que no se puede verificar", () => {
    expect(c("BX DIESEL", { fuel: "Diesel" })).toBe("pendiente");
    expect(c("CITROEN BX")).toBe("pendiente");
    expect(c("CITROËN BX TZD", { fuel: "Diesel" })).toBe("probable");
  });
  it("marca contradicciones como pendientes, no como confirmadas", () => {
    expect(c("BX Turbo D", { fuel: "Essence" })).toBe("pendiente");
    expect(c("BX Turbo D", { fuel: "Diesel", powerHp: 65 })).toBe("pendiente");
  });
  it("excluye gasolina, 4TC, piezas, miniaturas y otros modelos", () => {
    expect(c("Citroën BX 1.9 Sport", { fuel: "Essence" })).toBe("no_relevante");
    expect(c("BX GTI 16S")).toBe("no_relevante");
    expect(c("Citroën BX 4TC turbo")).toBe("no_relevante");
    expect(c("Alternateur Citroën BX turbo diesel")).toBe("no_relevante");
    expect(c("Compteur BX turbo diesel")).toBe("no_relevante");
    expect(c("Miniature Citroën BX Turbo Diesel 1/43 Norev")).toBe("no_relevante");
    expect(c("Revue technique BX turbo diesel")).toBe("no_relevante");
    expect(classifyByRules({ title: "Citroën XM Turbo D", make: "Citroën", model: "XM" }).classification).toBe("no_relevante");
  });
  it("registra siempre las razones", () => {
    const r = classifyByRules({ title: "BX TZD Turbo", fuel: "Diesel", powerHp: 90 });
    expect(r.reasons.length).toBeGreaterThan(1);
    expect(r.confidence).toBeGreaterThan(0.9);
  });
});
