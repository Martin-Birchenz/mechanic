const cloudinary = require("cloudinary").v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

function subirBufferACloudinary(buffer, folder = "gestorcar") {
  return new Promise((resolve, reject) => {
    if (!buffer) {
      return reject(new Error("No se recibió ningún buffer de imagen."));
    }

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      return reject(
        new Error(
          "Faltan credenciales de Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) en el .env del backend.",
        ),
      );
    }

    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation: [{ quality: "auto", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          return reject(
            error || new Error("Cloudinary no devolvió una URL segura."),
          );
        }
        resolve(result.secure_url);
      },
    );

    stream.end(buffer);
  });
}

module.exports = {
  cloudinary,
  subirBufferACloudinary,
};
