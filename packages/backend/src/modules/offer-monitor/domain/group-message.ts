/**
 * Mensagem de um grupo de WhatsApp, reduzida ao mínimo (BR-MON-008): só o dono, o grupo, o texto e a hora. Remetente,
 * telefone, LID e nome não têm campo aqui, então não há como chegar a banco, fila ou log.
 */
export interface GroupMessage {
  userId: string;
  /** Id canônico do grupo: `<dígitos>@g.us`. */
  groupId: string;
  text: string;
  receivedAt: Date;
}
