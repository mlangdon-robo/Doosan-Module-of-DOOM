/* eslint-disable */
const path = require("path");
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
    minimizer: [new EsbuildPlugin({ target: "es2017", legalComments: "none" })],
  },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        loader: "esbuild-loader",
        options: { target: "es2017", jsx: "transform" },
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
