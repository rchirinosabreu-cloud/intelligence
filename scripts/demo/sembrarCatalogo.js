import { seedDemoContent } from './contenidoCompleto.js';
import { seedDemoCommercial } from './comercialCompleto.js';
import { seedDemoDocuments } from './documentosFaro.js';
import { seedDemoOperations } from './operacionCompleta.js';

export async function seedDemoCatalog(context) {
  await seedDemoContent(context.prisma, context);
  await seedDemoCommercial(context);
  await seedDemoDocuments(context);
  await seedDemoOperations(context);
}
