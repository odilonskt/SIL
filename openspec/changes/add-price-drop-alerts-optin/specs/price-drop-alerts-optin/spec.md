## ADDED Requirements

### Requirement: Só recebe aviso quem se inscreveu
O sistema SHALL enviar aviso de queda de preço apenas a um destinatário com inscrição ativa para aquele produto e canal,
e SHALL guardar canal, data e texto do consentimento. SHALL NOT enviar a número ou conta sem inscrição.

#### Scenario: Destinatário sem inscrição
- **WHEN** o preço cai e existe um contato sem inscrição ativa para o produto
- **THEN** nenhuma mensagem é enviada a esse contato

### Requirement: Um aviso por inscrição e queda
O job SHALL enviar no máximo um aviso por inscrição e por queda de preço, mesmo se for reexecutado (idempotente).

#### Scenario: Job reexecutado
- **WHEN** o job roda duas vezes para a mesma queda
- **THEN** o destinatário recebe uma única mensagem

### Requirement: Descadastro imediato
Ao receber o pedido de sair, o sistema SHALL desativar a inscrição antes de qualquer novo envio e SHALL NOT enviar mais
avisos a ela.

#### Scenario: Pede para parar
- **WHEN** o destinatário responde PARAR
- **THEN** a inscrição fica inativa e o próximo ciclo do job não envia a ela

### Requirement: WhatsApp só com template aprovado
Para o WhatsApp Oficial, mensagem fora da janela de 24 h SHALL usar template com status aprovado pela Meta; sem
template aprovado o envio SHALL NOT ocorrer.

#### Scenario: Template pendente
- **WHEN** o template de aviso ainda está pendente de aprovação
- **THEN** o aviso por WhatsApp não é enviado e o motivo fica no log
