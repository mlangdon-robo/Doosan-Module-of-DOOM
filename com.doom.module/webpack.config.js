/* eslint-disable */
const path = require("path");
const crypto = require("crypto");
const fs = require("fs-extra");
const AdmZip = require("adm-zip");
const { EsbuildPlugin } = require("esbuild-loader");

const rootManifest = require("../manifest.json");
const packageName = rootManifest.packageName;
const manifest = require("./manifest.json");
const rootDir = path.join(__dirname, "../");
const buildDir = path.join(__dirname, "build");
const buildPkgDir = path.join(buildDir, packageName);
const outputDir = path.join(__dirname, "output");
const outputPkgDir = path.join(outputDir, packageName);

function copyIf(fileName, fromDir, toDir) {
  const from = path.join(fromDir, fileName);
  if (fileName && fs.existsSync(from)) fs.copySync(from, path.join(toDir, fileName));
}

function removeIf(fileName, fromDir) {
  const from = path.join(fromDir, fileName);
  if (fileName && fs.existsSync(from)) fs.removeSync(from);
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8");

function hashFile(filePath) {
  const raw = fs.readFileSync(filePath);
  const roundTrip = Buffer.from(textEncoder.encode(textDecoder.decode(raw)));
  return crypto.createHash("sha256").update(roundTrip).digest("hex");
}

function hashTree(rootDir) {
  const hashes = {};
  const skip = new Set([".DS_Store", "thumb.db", ".certificate"]);
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      if (skip.has(name)) continue;
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      let rel = full.slice(rootDir.length).replace(/\\/g, "/");
      if (!rel.startsWith("/")) rel = "/" + rel;
      hashes[rel] = hashFile(full);
    }
  };
  walk(rootDir);
  return hashes;
}

function evpBytesToKey(password, salt) {
  let derived = Buffer.alloc(0);
  let block = Buffer.alloc(0);
  const pass = Buffer.from(password);
  while (derived.length < 48) {
    block = crypto.createHash("md5").update(Buffer.concat([block, pass, salt])).digest();
    derived = Buffer.concat([derived, block]);
  }
  return { key: derived.subarray(0, 32), iv: derived.subarray(32, 48) };
}

function certificatePassphrase(packageName, salt) {
  const material = crypto.pbkdf2Sync("doosan-robotics_" + packageName, salt, 1, 32, "sha1");
  return material.toString("hex");
}

function encryptCertificate(packageName, payload) {
  const salt = crypto.randomBytes(32);
  const passphrase = certificatePassphrase(packageName, salt);
  const opensslSalt = crypto.randomBytes(8);
  const { key, iv } = evpBytesToKey(passphrase, opensslSalt);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const encrypted = Buffer.concat([
    Buffer.from("Salted__"),
    opensslSalt,
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return encrypted.toString("base64") + "@" + salt.toString("hex");
}

class PackagingModulePackage {
  apply(compiler) {
    compiler.hooks.beforeCompile.tap("PackagingModulePackage", () => {
      removeIf(packageName, outputDir);
      removeIf(packageName + ".dm", outputDir);
    });
    compiler.hooks.done.tapPromise("PackagingModulePackage", async () => {
      fs.copySync(path.join(__dirname, "src", "assets"), path.join(buildPkgDir, "assets"));
      copyIf("manifest.json", __dirname, buildPkgDir);
      const screenZip = new AdmZip();
      screenZip.addLocalFolder(buildPkgDir);
      const screenFile = path.join(buildDir, rootManifest.drscModulePackageFile);
      await screenZip.writeZipPromise(screenFile);
      fs.ensureDirSync(outputPkgDir);
      copyIf("assets", rootDir, outputPkgDir);
      copyIf("manifest.json", rootDir, outputPkgDir);
      copyIf(rootManifest.drscModulePackageFile, buildDir, outputPkgDir);
      const certificate = encryptCertificate(packageName, {
        root: hashTree(outputPkgDir),
        user: hashTree(buildPkgDir),
      });
      fs.writeFileSync(path.join(outputPkgDir, ".certificate"), certificate);
      const packed = new AdmZip();
      packed.addLocalFolder(outputPkgDir);
      const dm = path.join(outputDir, packageName + "_" + rootManifest.version + ".dm");
      await packed.writeZipPromise(dm);
      console.log("Packed " + dm);
    });
  }
}

module.exports = {
  entry: { bundle: "./src/index.tsx" },
  output: {
    path: buildPkgDir,
    filename: manifest.main,
  },
  resolve: {
    extensions: [".js", ".jsx", ".ts", ".tsx", ".json"],
  },
  plugins: [new PackagingModulePackage()],
  optimization: {
    minimizer: [new EsbuildPlugin({ target: "es2015", legalComments: "none" })],
  },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        loader: "esbuild-loader",
        options: {
          target: "es2015",
          jsx: "transform",
          tsconfig: path.resolve(__dirname, "./tsconfig.json"),
        },
        exclude: /node_modules\/(?!dart-api)/,
      },
      {
        test: /\.(c|sc|sa)ss$/,
        use: ["style-loader", "css-loader", "sass-loader"],
      },
      {
        test: /\.(png|jpe?g|gif|svg)$/i,
        type: "asset/resource",
        generator: { filename: "assets/images/[name][ext]" },
      },
    ],
  },
};
