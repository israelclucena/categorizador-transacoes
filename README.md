# Categorizador de Transações

[Read in English](README.en.md) · [O que ele faz](docs/funcionalidades.md) · [Desenvolvimento](docs/desenvolvimento.md)

Importe o extrato do banco (CSV ou OFX) e veja para onde foi o dinheiro. O app sugere a categoria de cada
transação, aprende com as suas correções e mostra orçamento, evolução dos meses e comparação com o mês anterior.
Tela em português ou inglês, claro ou escuro, no celular e no computador.

**Seus dados não saem do navegador:** não há servidor, e tudo fica guardado só no seu aparelho.

![Importar um extrato, conferir, corrigir uma categoria e exportar](docs/screenshots/fluxo-completo.gif)

Feito com Angular 22 (standalone e Signals), TypeScript e [ng-m3](https://github.com/israelclucena/ng-m3), minha
biblioteca de componentes Material 3. Os dados das telas são inventados.

## Três decisões técnicas

1. **Na dúvida, a linha não vira dinheiro errado.** `1.234` é mil ou um e pouco? A coluna inteira decide o separador
   decimal, a ordem da data e o sinal. O que continua em dúvida fica de fora, com o número da linha e o motivo.
2. **5.000 transações sem travar.** Um seletor do Material por linha levava 14 s para abrir 1.000. Agora a tabela
   desenha uma página e o seletor só existe na linha em edição; teclado, somas e leitor de tela continuam valendo
   para a lista inteira, e um teste no navegador mede o tempo.
3. **Duas abas abertas não se apagam.** Cada gravação junta o que a aba mudou com o que está salvo naquele momento, e
   desfazer reverte só o que aquela ação mudou.

As outras estão em [docs/desenvolvimento.md](docs/desenvolvimento.md#decisões-de-arquitetura).

## Como rodar

```bash
git clone https://github.com/israelclucena/categorizador-transacoes.git
cd categorizador-transacoes
npm install
npm start        # http://localhost:4200 e "Carregar dados de exemplo"
npm test         # testes de unidade e de componente
npm run e2e      # fluxo completo no navegador (antes, uma vez: npx playwright install chromium)
```

## Licença

[MIT](LICENSE)
