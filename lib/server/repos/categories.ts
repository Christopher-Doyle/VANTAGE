import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "../db";

type Client = Db | Prisma.TransactionClient;

export type CategoryDto = {
  id: string;
  name: string;
  type: "income" | "expense" | "transfer";
  colorIndex: number;
};

export async function listCategories(db: Client, userId: string): Promise<CategoryDto[]> {
  return db.category.findMany({
    where: { userId },
    orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, type: true, colorIndex: true },
  });
}
