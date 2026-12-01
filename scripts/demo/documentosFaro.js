// Documentos legibles dentro de la base de demostración, incluso sin Fireflies ni almacenamiento externo.
export async function seedDemoDocuments({ prisma, dataset, admin }) {
  const meetingAt = new Date(dataset.now.getTime() - 86400000);
  const title = 'Café Altura · Lanzamiento del café de temporada';
  const executiveSummary = 'El cliente aprobó el concepto de campaña. La primera pieza presentará el origen del café y la segunda mostrará la preparación en tienda.';
  await prisma.meetingMinute.create({ data: {
    source: 'DEMO', externalId: 'faro-cafe-lanzamiento', storageProvider: 'DEMO', title,
    status: 'READY', meetingAt, processedAt: meetingAt, durationSeconds: 1200, organizerEmail: admin.email,
    transcriptText: 'Juliana: El cliente eligió el concepto de origen.\nLaura: Prepararé los dos guiones para revisión.\nSofía: La sesión en tienda puede hacerse el jueves.',
    executiveSummary, actionItems: [
      { task: 'Preparar dos guiones para el lanzamiento de temporada', owner: 'Laura' },
      { task: 'Confirmar con el cliente la sesión en tienda', owner: 'Juliana' }
    ]
  } });
  const folder = await prisma.driveFolder.create({ data: { name: 'Campaña de temporada · Café Altura', subtitle: 'Documentos de trabajo del proyecto', createdById: admin.id } });
  const documents = [
    { name: 'Calendario de entregas.txt', folderId: null, text: 'Agencia Faro · Entregas de la semana\nLunes: revisar el guion de Café Altura.\nMiércoles: presentar la pieza de Hotel Mar Azul.\nViernes: entregar el reporte al cliente.\n' },
    { name: 'Brief de campaña.txt', folderId: folder.id, text: 'Agencia Faro · Café Altura\nObjetivo: presentar el café de temporada a los visitantes de la tienda.\nEntregables: un video sobre el origen y un carrusel de preparación.\nRevisión: validar el guion con el cliente antes de grabar.\n' }
  ];
  for (const doc of documents) {
    await prisma.driveFile.create({ data: {
      name: doc.name, folderId: doc.folderId, uploadedById: admin.id, mimeType: 'text/plain',
      sizeBytes: Buffer.byteLength(doc.text), storageArea: 'DEMO', storageProvider: 'DEMO',
      storageKey: 'faro/' + doc.name, metadata: { text: doc.text }
    } });
  }
}
