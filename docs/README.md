# Site institucional do Preço Certo

O site está em `docs/` para não substituir nem alterar o aplicativo que continua na raiz do repositório.

## Publicar pelo GitHub Pages

1. Abra **Settings → Pages** neste repositório.
2. Em **Build and deployment**, escolha **Deploy from a branch**.
3. Selecione a branch **main** e a pasta **/docs**.
4. Salve. O GitHub mostrará o endereço público do site.

Endereço esperado após ativar o Pages: https://ademir-123.github.io/preco-certo-atual/

## Configurações obrigatórias antes de divulgar

Edite `docs/config.js` e preencha:
- `operatorName`: razão social ou nome do controlador responsável.
- `operatorCnpj`: CNPJ aplicável.
- `contactEmail`: e-mail real de atendimento e privacidade.
- `whatsapp`: telefone com DDI e DDD, apenas números ou formato legível.
- `instagramUrl`: link oficial do perfil, se houver.
- `appUrl`: endereço público do aplicativo, quando definido.
- `playStoreUrl`: link oficial da Google Play, somente depois de publicado.

A página de cadastro utiliza o mesmo projeto Supabase Auth do aplicativo (contas compartilhadas). Para autenticação por Google e confirmação de e-mail no domínio do site, revise **Supabase → Authentication → URL Configuration** e inclua o domínio publicado nas URLs de redirecionamento permitidas, conforme a configuração do projeto.

## Lançamento

A contagem regressiva utiliza a data ilustrativa `02/02/2027`. Confirme a data real antes de anunciar como compromisso oficial.

## Revisão jurídica

As páginas de Privacidade e Termos são minutas iniciais baseadas nos fluxos atualmente identificados no aplicativo. Antes de publicar, valide a identidade do controlador, os fornecedores efetivamente utilizados, os prazos de retenção, os canais para exercício de direitos e o texto com profissional jurídico. Não publique enquanto os campos de identificação e contato estiverem em branco.
