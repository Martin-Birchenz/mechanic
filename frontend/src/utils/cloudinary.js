const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

export async function subirACloudinary(file, folder = "gestorcar") {
  if (!file) throw new Error("No se seleccionó ningún archivo.");

  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      "Falta configurar VITE_CLOUDINARY_CLOUD_NAME o VITE_CLOUDINARY_UPLOAD_PRESET en el .env",
    );
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", UPLOAD_PRESET);
  formData.append("folder", folder);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
    {
      method: "POST",
      body: formData,
    },
  );

  const data = await res.json();
  if (!res.ok || !data.secure_url) {
    throw new Error(
      data?.error?.message || "Error al subir imagen a Cloudinary",
    );
  }

  return data.secure_url;
}
