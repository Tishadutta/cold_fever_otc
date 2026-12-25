import type { FastifyInstance } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  updateDarkStoreLocation,
  findNearestDarkStore,
} from "../services/geolocation.service";
import {
  getAddressServiceability,
  identifyAddressLocation,
} from "../services/deliveryAvailability.service";

export async function geolocationRoutes(app: FastifyInstance) {
  app.post(
    "/delivery/serviceability/address",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["address"],
          properties: {
            address: {
              type: "string",
              minLength: 10,
              maxLength: 500,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { address } = request.body as { address: string };

      try {
        const location = await identifyAddressLocation(address);

        if (!location) {
          return reply.code(422).send({
            status: "error",
            message: "We could not identify this address. Please enter a more complete delivery address.",
          });
        }

        const data = await getAddressServiceability(
          location.latitude,
          location.longitude,
          {
            city: location.city,
            state: location.state,
            country: location.country,
          },
        );

        return reply.send({
           status: "success",
           data: {
            ...data,
            latitude: location.latitude,
            longitude: location.longitude,
        },
      });
      } catch (error) {
        request.log.error(error);
        return reply.code(503).send({
          status: "error",
          message: "Address serviceability is temporarily unavailable",
        });
      }
    },
  );
  app.get(
    "/delivery/serviceability",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          required: ["latitude", "longitude"],
          properties: {
            latitude: { type: "number", minimum: -90, maximum: 90 },
            longitude: { type: "number", minimum: -180, maximum: 180 },
          },
        },
      },
    },
    async (request, reply) => {
      const { latitude, longitude } = request.query as { latitude: number; longitude: number };
      try {
        const data = await getAddressServiceability(latitude, longitude);
        return reply.send({ status: "success", data });
      } catch (error) {
        request.log.error(error);
        return reply.code(503).send({ status: "error", message: "Address serviceability is temporarily unavailable" });
      }
    },
  );

  // Admin updates a dark store's geographic coordinates.
  app.patch(
    "/dark-stores/:id/location",
    {
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const body = request.body as {
        latitude: number;
        longitude: number;
      };

      if (
        !Number.isFinite(body.latitude) ||
        body.latitude < -90 ||
        body.latitude > 90 ||
        !Number.isFinite(body.longitude) ||
        body.longitude < -180 ||
        body.longitude > 180
      ) {
        return reply.code(400).send({
          status: "error",
          message: "Valid latitude and longitude are required",
        });
      }

      try {
        const store = await updateDarkStoreLocation(
          id,
          body.latitude,
          body.longitude,
        );

        return reply.send({
          status: "success",
          message: "Dark store location updated",
          data: store,
        });
      } catch (error) {
        return reply.code(404).send({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Unable to update location",
        });
      }
    },
  );

  // Legacy nearest-store lookup uses the same configured coverage radius as checkout.
  app.get("/dark-stores/nearest", async (request, reply) => {
    const query = request.query as {
      latitude?: string;
      longitude?: string;
    };

    const latitude = Number(query.latitude);
    const longitude = Number(query.longitude);

    if (
      query.latitude === undefined ||
      query.longitude === undefined ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return reply.code(400).send({
        status: "error",
        message: "Valid latitude and longitude are required",
      });
    }

    try {
      const store = await findNearestDarkStore(latitude, longitude);

      if (!store) {
        return reply.code(404).send({
          status: "error",
          message: "No active dark store found within the configured coverage area",
        });
      }

      return reply.send({
        status: "success",
        message: "Nearest dark store found",
        data: store,
      });
    } catch (error) {
      request.log.error(error);

      return reply.code(500).send({
        status: "error",
        message: "Unable to find nearest dark store",
      });
    }
  });
}
