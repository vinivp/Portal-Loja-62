# Portal do Cartazista

Aplicação independente em React, TypeScript e Vite, com Cloudflare Workers e D1. Mantém pedidos de cartazes, anotações, cardápios, aniversários, férias, calculadoras de ponto, ferramentas dos líderes e cadastro interno. Nenhuma dependência do Firebase no código em execução.

## Dados e permissões

Os módulos de férias, cardápio e aniversariantes estão temporariamente desativados (interface e API), sem exclusão dos registros ou código. Podem ser reativados em `portalModules` em `src/portal.ts`. Os atalhos Portal Antigo, Portal Novo e Apex apontam aos mesmos sistemas externos; Apex conserva a permissão anterior.

A migração inicial cria **um banco D1 separado e vazio**: cardápios, aniversários, férias e cadastros internos começam sem registros. Anotações são individuais por conta. Não há importação, alteração nem exclusão dos dados anteriores do Firebase. O rascunho de pedido de cartazes continua local, separado pelo identificador da conta, e gera PDF da lista de produção.

| Recurso | Desenvolvedor e gerência | Líder e colaborador |
| --- | --- | --- |
| Cardápio, aniversários e férias | Consultar e editar | Consultar |
| Anotações | Apenas da própria conta | Apenas da própria conta |
| Cadastro interno | Consultar e editar | Sem acesso |
| Escala e Apex | Disponíveis | Só para o líder |
| Gerenciar senhas dos perfis | Somente desenvolvedor | Sem acesso |

O gerador de escala continua em desenvolvimento, conforme a versão anterior. O cadastro de colaboradores não cria contas. Somente Desenvolvedor e Colaborador podem entrar; Gerência e Líder ficam reservados e bloqueados, preservando registros históricos. Os e-mails existentes dos dois perfis ativos continuam funcionando. Os nomes de exibição e os textos são independentes de loja; as imagens e cores originais são preservadas. A validação é feita no servidor; as chaves anteriores continuam válidas. Novas senhas são derivadas no navegador com PBKDF2-SHA-256 (600.000 iterações e salt individual); o servidor armazena apenas um verificador adicional com salt aleatório. Nenhuma senha em texto claro nem prova reutilizável fica persistida. A sessão usa cookie HttpOnly/Secure/SameSite Strict, expira após 12 horas e pode ser revogada. O Desenvolvedor pode definir ou gerar uma nova senha para o Colaborador e desativar seu acesso. Também pode alterar a própria senha informando a atual; as outras sessões são revogadas. A nova senha pode ser visualizada/copiada apenas na confirmação, e não há recuperação do texto anterior. O acesso principal é provisionado inicialmente fora do painel. Não publique credenciais nem exportações do banco.

## Desenvolvimento e publicação

Node.js 24:
1. `npm ci`
2. `npm run build` (testes, lint, TypeScript, produção ).
3. `npm run db:local` cria a estrutura no D1 local. Gere uma credencial de desenvolvimento independente com `node scripts/provision-owner.mjs /tmp/portal-local-privado` e aplique com `npx wrangler d1 execute portal-loja62 --local --file /tmp/portal-local-privado/owner.sql`. O arquivo owner-access.json contém a senha de teste; mantenha-o privado.
4. `npx wrangler dev --local` serve o site e a API. Não use `vite dev` isoladamente para testar login.
5. Para produção, crie um banco D1 exclusivo, substitua o UUID no wrangler.jsonc, confira a conta e execute `npm run db:remote`. Provisione o acesso principal com um diretório privado novo e aplique o SQL com `--remote` somente no banco novo. Nunca execute o SQL de provisionamento em banco já usado. Aplique `npm run deploy` após testar.

A API usa a mesma origem do site. As seções são lidas em lote a cada 20 segundos quando visíveis, e atualizadas por comparação atômica de revisão e conteúdo. Falhas e conflitos não sobrescrevem dados. O Worker serve os assets do Vite e o D1 é acessado apenas no servidor. A hospedagem anterior deve permanecer disponível como contingência até a versão Cloudflare ser verificada. O endereço antigo pode ser redirecionado após aprovação.

Documentação Cloudflare: https://developers.cloudflare.com/d1/worker-api/ e https://developers.cloudflare.com/workers/static-assets/
