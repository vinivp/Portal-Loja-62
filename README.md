# Portal Loja 62

Aplicação interna da Loja 62 em React, TypeScript, Vite e Firebase. Reúne pedidos de cartazes, anotações da conta, cardápios, aniversários, férias, calculadoras de ponto e ferramentas dos líderes.

## Uso diário

- Entre com a conta institucional autorizada. Os botões de perfil preenchem apenas o e-mail. Ao terminar em um computador compartilhado, use **Sair**.
- Na página inicial, **Abrir pedido** leva diretamente à lista do CPD. Em **Pedido de Cartaz**, inclua os códigos redutores e preços, edite a lista e gere o PDF para o CPD. O rascunho fica nesse navegador, separado pelo identificador da conta. Ele permanece depois de sair. Use **Novo pedido** para limpar a lista quando terminar. Evite dados pessoais nesse rascunho. Ao digitar, informe os centavos, por exemplo 1250 para R$ 12,50. Ao colar, use o valor em reais, como R$ 12,50. Termine ou limpe o item em edição para gerar o PDF.
- **Anotações** são sincronizadas por conta. Pessoas que usam o mesmo login veem o mesmo texto. O rascunho permanece em memória durante a navegação nesta aba até salvar ou sair da conta.
- O painel calcula as férias de hoje pelas datas da loja, no fuso de São Paulo, descartando registros já marcados como retornados. A calculadora indica quando o horário pertence ao dia seguinte e mantém os valores ao alternar entre jornadas.
- Em **Admin Cardápio**, revise o mês e os itens reconhecidos antes de confirmar. A importação preserva datas ausentes, dias editados à mão e registros com mais itens. O limite é de nove itens importados por dia. Um PDF de vários meses usa o mês com mais datas reconhecidas.
- Ao aparecer **Não salvo**, confira os registros e a conexão antes de tentar novamente.

## Permissões

| Recurso | Desenvolvedor e gerência | Líder e colaborador |
| --- | --- | --- |
| Cardápio, aniversários e férias | Consultar e editar | Consultar |
| Anotações | Apenas da própria conta | Apenas da própria conta |
| Cadastro interno | Consultar e editar | Sem acesso |
| Escala e Apex | Disponíveis | Só para o líder |

O cadastro de colaboradores é informativo. Criar ou editar um registro não cria uma conta no Firebase Authentication, nem muda a autorização no banco. Os perfis institucionais estão em `src/portal.ts`. As regras verificam os UIDs autorizados no Firestore. Nunca publique senhas, chaves privadas, tokens ou exportações do banco. Se uma senha for exposta, combine a troca com os responsáveis e revise as sessões ativas.

## Desenvolvimento

Use Node.js 24 e um projeto Firebase de desenvolvimento.

1. Execute `npm ci` e copie `.env.example` para `.env.local`.
2. Configure as variáveis públicas `VITE_FIREBASE_*` do aplicativo Web e defina `VITE_FIREBASE_AUTH_ENABLED=true`. Sem autenticação configurada, o login fica indisponível.
3. Ative o login por e-mail e senha no Firebase Authentication e configure os perfis de teste. Use somente dados fictícios.
4. Prepare o Firestore conforme a seção abaixo e execute `npm run dev`.

## Banco e publicação

O aplicativo usa o banco padrão do Cloud Firestore. Para um ambiente **novo e vazio**, use um canal administrativo para criar os documentos iniciais. Nunca substitua quadros existentes por listas vazias.

| Documento | Conteúdo |
| --- | --- |
| `loja62Controle/acessos` | Campos de texto `desenvolvedor`, `gerente`, `lider` e `colaborador`, cada um com o UID da conta correspondente. Sem acesso direto pelo aplicativo. |
| `loja62Painel/birthdays`, `loja62Painel/vacations`, `loja62Painel/menus` | Campo `content` com a lista do quadro em JSON, como texto. Em ambiente vazio, use `[]`. |
| `loja62Painel/users` | Lista JSON dos cadastros internos. Opcional até a primeira gravação. |
| `loja62Notas/{uid}` | Campo `content` com texto simples, opcional até a primeira gravação. |

O cliente lê documentos individuais. Cada gravação usa uma transação que confere o conteúdo lido e incrementa `revision` em uma unidade. Documentos iniciais sem esse campo partem da revisão zero. As regras limitam os campos, o tamanho e as operações. A estrutura dentro do JSON é validada no aplicativo. O documento antigo `portal/loja62` fica restrito à administração do projeto. Não conceda acesso a ele pelo aplicativo.

- `npm test` executa os testes com dados fictícios.
- `npm run lint` executa o ESLint.
- `npm run build` testa a lógica, verifica os tipos, gera o site e otimiza apenas a cópia da logo em `dist`.
- A publicação do site na Vercel e a publicação de `firestore.rules` no Firebase são independentes. Confira o projeto, valide as regras no simulador e verifique a prévia antes de atualizar a produção. Para publicar somente regras com a CLI do Firebase, use `firebase deploy --only firestore:rules --project ID_DO_PROJETO`.

Antes de trocar um UID, planeje o acesso às anotações correspondentes. Reinicializar uma senha no mesmo usuário preserva o UID.
