/** Compara una marca con la anterior: avisa si cambió y, si no se pudo leer, lo dice una sola vez por caída. */
export function crearVigia(leer: () => Promise<string>, alCambiar: () => void, alFallar: (error: unknown) => void): () => Promise<void> {
  let anterior: string | null = null;
  let fallando = false;
  return async () => {
    try {
      const marca = await leer();
      if (anterior !== null && marca !== anterior) alCambiar();
      anterior = marca;
      fallando = false;
    } catch (error) {
      if (!fallando) alFallar(error);
      fallando = true;
    }
  };
}
