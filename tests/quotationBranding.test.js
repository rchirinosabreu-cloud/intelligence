import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFParse } from 'pdf-parse';
import sharp from 'sharp';
import { proposalEmail } from '../src/lib/quotationDelivery.js';
import { generateQuotationPdfBuffer } from '../src/services/quotationPdfService.js';

const issuer = { agencyIssuer: true, razonSocial: 'Taller del Río S.A.S.', nit: '123456789-0', email: 'propuestas@rio.example' };
const proposal = {
  consecutive: 4, emisor_type: 'BRAIN_STUDIO', client_name: 'Cliente de muestra',
  currency: 'COP', items: [], total_amount: 0, is_tax_exempt: true
};
const message = {
  consecutive: 4, clientName: proposal.client_name, issuerName: issuer.razonSocial,
  agencyEmail: issuer.email, link: 'https://rio.example/cotizaciones/ver/muestra'
};

test('el correo de una agencia usa su logo, color y texto legible en el botón con acento claro', () => {
  const { html } = proposalEmail({ ...message, branding: { logoUrl: '/api/agency-logo', accentColor: '#FFFF00' } });
  assert.match(html, /src="https:\/\/rio\.example\/api\/agency-logo"/);
  assert.match(html, /bgcolor="#FFFF00"/i);
  assert.match(html, /color:#000000;[^">]*">Ver y aceptar la propuesta/i);
  assert.match(html, /Taller del Río/);
  const basic = proposalEmail(message).html;
  assert.doesNotMatch(basic, /<img\b/);
});

test('el PDF conserva la identidad legal e incorpora el color y el logo del emisor', async () => {
  const logo = await sharp({create: {width: 60, height: 24, channels: 3, background: '#A02030'}}).png().toBuffer();
  const pdf = generateQuotationPdfBuffer(proposal, issuer, { accentColor: '#FAEEDD', logo });
  assert.match(pdf.toString('latin1'), /\/Subtype\s*\/Image\b/);
  const parsed = new PDFParse({ data: pdf });
  try {
    const shot = await parsed.getScreenshot({ first: 1, scale: 1, imageDataUrl: false });
    const pixel = await sharp(shot.pages[0].data).extract({ left: 4, top: 4, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    // PDF rasterizers can round an sRGB channel by one level.
    assert.ok([250, 238, 221].every((channel, index) => Math.abs(pixel[index] - channel) <= 2));
    assert.equal((await parsed.getInfo()).info.Author, issuer.razonSocial);
    assert.match((await parsed.getText()).text, /NIT 123456789-0/);
  } finally { await parsed.destroy(); }
});
