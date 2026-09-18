-- Adiciona índices em chaves estrangeiras usadas em toda checagem de
-- ownership (userId) e nos principais caminhos de consulta, seguindo o
-- mesmo padrão já usado em Notification/ApiKey/AffiliateLinkClick.
-- Mudança puramente aditiva: não altera dados nem comportamento existente.

-- CreateIndex
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");

-- CreateIndex
CREATE INDEX "Feedback_userId_idx" ON "Feedback"("userId");

-- CreateIndex
CREATE INDEX "Feedback_productId_idx" ON "Feedback"("productId");

-- CreateIndex
CREATE INDEX "FeedbackLike_feedbackId_idx" ON "FeedbackLike"("feedbackId");

-- CreateIndex
CREATE INDEX "ProductViewLog_productId_idx" ON "ProductViewLog"("productId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "AffiliateLink_userId_idx" ON "AffiliateLink"("userId");

-- CreateIndex
CREATE INDEX "AffiliateLink_productId_idx" ON "AffiliateLink"("productId");

-- CreateIndex
CREATE INDEX "Subscription_planId_idx" ON "Subscription"("planId");

-- CreateIndex
CREATE INDEX "Payment_userId_idx" ON "Payment"("userId");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_idx" ON "SupportTicket"("userId");

-- CreateIndex
CREATE INDEX "ContentTemplate_userId_idx" ON "ContentTemplate"("userId");

-- CreateIndex
CREATE INDEX "Campaign_userId_idx" ON "Campaign"("userId");

-- CreateIndex
CREATE INDEX "Campaign_templateId_idx" ON "Campaign"("templateId");

-- CreateIndex
CREATE INDEX "Campaign_connectionId_idx" ON "Campaign"("connectionId");

-- CreateIndex
CREATE INDEX "CampaignProduct_productId_idx" ON "CampaignProduct"("productId");

-- CreateIndex
CREATE INDEX "OAuthAccount_userId_idx" ON "OAuthAccount"("userId");

-- CreateIndex
CREATE INDEX "SocialConnection_userId_idx" ON "SocialConnection"("userId");

-- CreateIndex
CREATE INDEX "SalesPost_userId_idx" ON "SalesPost"("userId");

-- CreateIndex
CREATE INDEX "SalesPost_affiliateLinkId_idx" ON "SalesPost"("affiliateLinkId");

-- CreateIndex
CREATE INDEX "SalesPostTarget_salesPostId_idx" ON "SalesPostTarget"("salesPostId");

-- CreateIndex
CREATE INDEX "SalesPostTarget_connectionId_idx" ON "SalesPostTarget"("connectionId");
