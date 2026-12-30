import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Prévia descartável para validação de interface. Não publicar no domínio da loja.
export default defineConfig(({ command }) => {
  if (command === "build" && (process.env.VERCEL_ENV !== "preview" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "testes/loja62-interface-isolada")) {
    throw Error("Esta versão de teste só pode ser compilada na prévia isolada.");
  }
  return {
    plugins: [react(), {
      name: "verificar-isolamento",
      generateBundle() {
        const paths = [...this.getModuleIds()].map(file => file.replaceAll("\\", "/"));
        if (!paths.some(file => file.endsWith("/tests/interface/dados.ts")) ||
            paths.some(file => /\/src\/firebase\.ts|\/node_modules\/@?firebase\//.test(file))) {
          throw Error("Compilação rejeitada. A simulação não pode acessar o Firebase.");
        }
        console.log("Testes de interface isolados do Firebase");
      },
    }],
    resolve: {
      alias: [{ find: /^\.\/firebase$/, replacement: fileURLToPath(new URL("./tests/interface/dados.ts", import.meta.url)) }],
    },
    envPrefix: "LOJA_FICTICIA_",
  };
});
