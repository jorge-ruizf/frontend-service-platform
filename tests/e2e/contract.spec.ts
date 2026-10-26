import { test, expect } from "../fixtures/auth";

/**
 * Live OpenAPI contract gate.
 *
 * The backend is the immutable source of truth. Before exercising the UI, this
 * spec asserts that the endpoints the frontend depends on are still published
 * with the expected request/response shapes. It only reads `/v3/api-docs` and
 * never mutates data.
 */

const API = process.env.PUBLIC_API_URL || "http://localhost:8080";

interface OpenApi {
  paths: Record<string, unknown>;
  components: {
    schemas: Record<
      string,
      {
        properties?: Record<string, { type?: string; enum?: string[] }>;
        required?: string[];
      }
    >;
  };
}

test.describe("OpenAPI contract", () => {
  test("exposes the HU-06/07/10/11/12/13/14 endpoints", async ({ request }) => {
    const res = await request.get(`${API}/v3/api-docs`);
    expect(res.status()).toBe(200);

    const spec = (await res.json()) as OpenApi;
    const paths = Object.keys(spec.paths);

    for (const path of [
      "/api/auth/login",
      "/api/users/me",
      "/api/users/me/provider-onboarding",
      "/api/users/me/inactivate",
      "/api/users/register",
      "/api/services",
      "/api/services/{id}",
      "/api/services/{id}/inactivate",
      "/api/categories",
      "/api/schedules/service/{serviceId}",
      "/api/blocks/provider",
      "/api/blocks/{id}",
      "/api/reservations",
      "/api/reservations/provider",
      "/api/availability",
      "/api/clients/{id}/reservations",
    ]) {
      expect(paths, `${path} must be published`).toContain(path);
    }
  });

  test("reservation and availability schemas match the frontend types", async ({
    request,
  }) => {
    const spec = (await (
      await request.get(`${API}/v3/api-docs`)
    ).json()) as OpenApi;
    const schemas = spec.components.schemas;

    const reserva = schemas.ReservaRequest;
    expect(reserva).toBeTruthy();
    expect(Object.keys(reserva.properties || {})).toEqual(
      expect.arrayContaining(["idServicio", "fecha", "fechaInicio"])
    );
    expect(reserva.required).toEqual(
      expect.arrayContaining(["idServicio", "fecha", "fechaInicio"])
    );

    const slot = schemas.AvailabilitySlotResponse;
    expect(slot?.properties?.estado?.enum).toEqual(
      expect.arrayContaining(["LIBRE", "OCUPADA", "BLOQUEADA"])
    );

    const serviceRequest = schemas.ServiceRequest;
    expect(serviceRequest.required).toEqual(
      expect.arrayContaining([
        "nombre",
        "categoria",
        "duracion",
        "precio",
        "idRecursos",
      ])
    );

    const inactivate = schemas.InactivarCuentaRequest;
    expect(inactivate.required).toContain("confirmar");
  });
});
