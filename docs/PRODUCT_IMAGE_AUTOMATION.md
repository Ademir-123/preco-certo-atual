# Busca de imagens e edição de produtos

O painel de gestão inclui edição de nome, tamanho, categoria, preços, validade e imagem. A escolha da imagem só é persistida após a confirmação do formulário.

## Fontes

- Google Images via SerpApi é opcional e exige o segredo `SERPAPI_KEY`.
- Wikimedia Commons é a alternativa sem chave; a função filtra Public Domain, CC0, CC BY e CC BY-SA.
- A ordenação visual de até oito imagens exige `OPENROUTER_API_KEY`. Sem ela, resultados são apresentados sem ranqueamento por IA.

## Limites

10 pesquisas por usuário/hora e 50 por mercado/dia. As reservas são aplicadas no servidor.

## Direitos e armazenamento

O app guarda URL e metadados de origem/licença. Resultados SerpApi não são presumidos licenciados; o mercado precisa verificar direitos. Wikimedia é filtrado para licenças comerciais compatíveis, mas atribuição e termos continuam válidos. As imagens não são copiadas automaticamente para Storage; upload manual permanece disponível.

## Privacidade

A leitura pública de `markets` é limitada a colunas não sensíveis. Telefone e responsável ficam em `market_private_profiles`, tabela com RLS por mercado: somente usuários autenticados vinculados ao mercado como `owner` ou `manager` podem ler os próprios dados. Um trigger sincroniza os dados legados de `markets` para a tabela privada.