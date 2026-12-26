import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";

export type ServerApp = Parameters<FastifyPluginAsyncTypebox>[0];
