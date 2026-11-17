
import type { FastifyInstance } from "fastify";

import {
  listActiveProducts,
  findActiveProductById,
  addProduct,
  editProduct,
  deactivateProduct,
} from "../services/product.service";

import {
  authenticate,
  authorizeRoles,
} from "../middleware/auth.middleware";

const productIdPattern =
  "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

const createProductSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["name", "price", "stock"],
    properties: {
      name: { type: "string", minLength: 1, maxLength: 150 },
      description: { type: "string" },
      price: {
        type: "string",
        pattern: "^(?!0+(\\.0{1,2})?$)[0-9]+(\\.[0-9]{1,2})?$",
      },
      stock: { type: "integer", minimum: 0 },
      category: {
        type: "string",
        enum: ["cold", "fever", "combo", "general"],
      },
    },
  },
};

const updateProductSchema = {
  params: {
    type: "object",
    additionalProperties: false,
    required: ["id"],
    properties: {
      id: {
        type: "string",
        pattern: productIdPattern,
      },
    },
  },
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 150 },
      description: { type: "string" },
      price: {
        type: "string",
        pattern: "^(?!0+(\\.0{1,2})?$)[0-9]+(\\.[0-9]{1,2})?$",
      },
      stock: { type: "integer", minimum: 0 },
      category: {
        type: "string",
        enum: ["cold", "fever", "combo", "general"],
      },
    },
  },
};

export async function productRoutes(
  app: FastifyInstance,
): Promise<void> {
  // Get all active products
  app.get("/products", async (_request, reply) => {
    try {
      const products = await listActiveProducts();

      return reply.code(200).send({
        status: "success",
        count: products.length,
        data: products,
      });
    } catch (error: unknown) {
      app.log.error(error);

      return reply.code(500).send({
        status: "error",
        message: "Failed to retrieve products",
      });
    }
  });

  // Get one active product by ID
  app.get<{ Params: { id: string } }>(
    "/products/:id",
    async (request, reply) => {
      if (!new RegExp(productIdPattern, "i").test(request.params.id)) {
        return reply.code(400).send({
          status: "error",
          message: "Invalid product ID format",
        });
      }

      try {
        const product = await findActiveProductById(request.params.id);

        if (!product || !product.isActive) {
          return reply.code(404).send({
            status: "error",
            message: "Product not found",
          });
        }

        return reply.code(200).send({
          status: "success",
          data: product,
        });
      } catch (error: unknown) {
        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to retrieve product",
        });
      }
    },
  );

  // Update an existing active product (admin only)
  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      description?: string;
      price?: string;
      stock?: number;
      category?: "cold" | "fever" | "combo" | "general";
    };
  }>(
    "/products/:id",
    {
      schema: updateProductSchema,
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      try {
        if (
          request.body.name !== undefined &&
          request.body.name.trim().length === 0
        ) {
          return reply.code(400).send({
            status: "error",
            message: "Product name cannot be empty",
          });
        }

        const product = await editProduct(
          request.params.id,
          request.body,
        );

        if (!product) {
          return reply.code(404).send({
            status: "error",
            message: "Product not found",
          });
        }

        return reply.code(200).send({
          status: "success",
          message: "Product updated successfully",
          data: product,
        });
      } catch (error: unknown) {
        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to update product",
        });
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/products/:id",
    {
      schema: { params: updateProductSchema.params },
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      try {
        const product = await deactivateProduct(request.params.id);
        if (!product) return reply.code(404).send({ status: "error", message: "Product not found" });
        return reply.code(200).send({ status: "success", message: "Product deactivated", data: product });
      } catch (error: unknown) {
        app.log.error(error);
        return reply.code(500).send({ status: "error", message: "Failed to deactivate product" });
      }
    },
  );

  // Create a product (admin only)
  app.post<{
    Body: {
      name: string;
      description?: string;
      price: string;
      stock: number;
      category?: "cold" | "fever" | "combo" | "general";
    };
  }>(
    "/products",
    {
      schema: createProductSchema,
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      const { name, description, price, stock, category } = request.body;

      try {
        const product = await addProduct({
          name: name.trim(),
          description,
          price,
          stock,
          category,
        });

        return reply.code(201).send({
          status: "success",
          data: product,
        });
      } catch (error: unknown) {
        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to create product",
        });
      }
    },
  );
}
