export interface ContentTemplatePreset {
  id: string;
  name: string;
  body: string;
}

// Templates prontos pra quem não quer escrever do zero — só texto com os
// mesmos placeholders que renderTemplate() já substitui por dados reais do
// produto (nunca preço/desconto inventado). O usuário escolhe um, ele entra
// no campo de texto, e pode editar livremente antes de salvar como o
// template dele.
//
// Sintaxe pt-BR de chave simples (issue #194, ver design.md D1 da change
// `validar-templates-de-conteudo`); presets antigos usavam `{{productName}}`
// etc. `{desconto}` não é usado aqui: sem a issue #184 (desconto verificado)
// a variável nunca tem valor e a linha sempre seria removida — nenhum
// preset pronto deve depender dela ainda.
//
// Apelo emocional SEM afirmação falsa (BR-CONT-001): a emoção vem de ocasião e
// de convite ("pensando em presentear alguém?"), nunca de urgência, escassez
// ou depoimento que o dado não sustenta. Todo fato fica na MESMA linha da sua
// variável: sem o dado, renderTemplate() remove a linha inteira e o texto
// continua verdadeiro. A lista de frases proibidas está em
// content-template-presets.spec.ts.
export const CONTENT_TEMPLATE_PRESETS: ContentTemplatePreset[] = [
  {
    id: 'oferta-com-desconto',
    name: 'Oferta com desconto',
    // Sem markdown (~~riscado~~, **negrito**): os publishers mandam texto
    // puro, sem parse_mode — formatação assim apareceria literal na mensagem.
    body: '🔥 {nome} em oferta!\n\nDe {preco_original} por apenas {preco}\n\n👉 {link}',
  },
  {
    id: 'achadinho-direto',
    name: 'Achadinho direto ao ponto',
    body: '{nome} — {preco}\n\nLink: {link}',
  },
  {
    id: 'prazo-do-cupom',
    name: 'Prazo do cupom (urgência real)',
    // A urgência é o prazo REAL do cupom: a linha cita {cupom} e {validade}, então some sozinha sem cupom válido.
    body: '⏳ Cupom {cupom}: vale até {validade}\n\n{nome} por {preco}\n\n👉 {link}\n\n(link de afiliado)',
  },
  {
    id: 'achado-em-destaque',
    name: 'Achado em destaque',
    body: '👀 Olha esse achado: {nome}\n\nPor {preco} em {marketplace}\n\n👉 {link}',
  },
  {
    id: 'cupom',
    name: 'Cupom de desconto',
    body: '🎟️ Cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n👉 {link}\n\n(link de afiliado)',
  },
  {
    id: 'presente-afeto',
    name: 'Presente com carinho',
    body: '🎁 Pensando em presentear alguém especial?\n\n{nome} por {preco}\n\n💌 {link}',
  },
  {
    id: 'autocuidado',
    name: 'Um mimo pra você',
    body: 'Que tal se dar um mimo? 💛\n\n{nome} por {preco}\n\n👉 {link}',
  },
  {
    id: 'curiosidade',
    name: 'Curiosidade',
    body: 'Já viu esse? 👀\n\n{nome}\n\nPor {preco} em {marketplace}\n\n🔗 {link}',
  },
  {
    id: 'queda-de-preco',
    name: 'Queda de preço (só com preço anterior)',
    // "Antes" cita {preco_original}: só aparece quando o preço anterior é maior que o atual (template-facts.ts).
    body: '📉 Antes: {preco_original}\nAgora: {preco}\n\n{nome}\n\n👉 {link}',
  },
];
