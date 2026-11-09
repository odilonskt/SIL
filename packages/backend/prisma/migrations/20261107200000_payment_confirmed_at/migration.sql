-- Instante da confirmação do pagamento: a revogação por reembolso compara a ordem de CONFIRMAÇÃO entre os
-- pagamentos do usuário, não a do checkout (createdAt).
ALTER TABLE "Payment" ADD COLUMN "confirmedAt" TIMESTAMP(3);

-- Linhas já confirmadas: a melhor aproximação disponível é a criação (o código cai em createdAt quando é null).
UPDATE "Payment" SET "confirmedAt" = "createdAt" WHERE "status" = 'CONFIRMED';
