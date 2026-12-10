const TIPOS_ACEITOS = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const TAMANHO_MAX_ARQUIVO_ORIGINAL = 15 * 1024 * 1024; // 15 MB antes de comprimir
const DIMENSAO_MAXIMA_PX = 1280;
const QUALIDADE_JPEG = 0.82;

function carregarImagemHtml(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler o arquivo de imagem.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Valida, redimensiona (máx. 1280px no maior lado) e comprime uma foto para JPEG
 * em Data URL, garantindo envio rápido no mobile e respeito ao limite do servidor Devvit.
 */
export async function processarImagemParaUpload(file: File): Promise<string> {
  if (!TIPOS_ACEITOS.has(file.type.toLowerCase())) {
    throw new Error('Formato não suportado. Use imagens JPG, PNG ou WebP.');
  }

  if (file.size > TAMANHO_MAX_ARQUIVO_ORIGINAL) {
    throw new Error('A imagem original é muito grande (máx. 15 MB).');
  }

  const img = await carregarImagemHtml(file);
  const { naturalWidth, naturalHeight } = img;

  if (!naturalWidth || !naturalHeight) {
    throw new Error('Dimensões da imagem inválidas.');
  }

  const escala = Math.min(1, DIMENSAO_MAXIMA_PX / Math.max(naturalWidth, naturalHeight));
  const largura = Math.max(1, Math.round(naturalWidth * escala));
  const altura = Math.max(1, Math.round(naturalHeight * escala));

  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem neste navegador.');
  }

  // Fundo branco evita transparência preta ao exportar PNG para JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(img, 0, 0, largura, altura);

  return canvas.toDataURL('image/jpeg', QUALIDADE_JPEG);
}
