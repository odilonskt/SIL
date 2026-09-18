-- Prepara o banco pra suportar exclusão de conta com segurança: dados que
-- pertencem exclusivamente ao usuário caem em cascata, e Payment (registro
-- financeiro com retenção legal) sobrevive perdendo só o vínculo pessoal.
-- Não altera nenhum dado existente — só a ação de FK executada em um DELETE
-- futuro. Não introduz, por si só, nenhum endpoint de exclusão de conta.

-- Feedback.userId -> Cascade
ALTER TABLE "Feedback" DROP CONSTRAINT "Feedback_userId_fkey";
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- FeedbackLike.feedbackId / userId -> Cascade
ALTER TABLE "FeedbackLike" DROP CONSTRAINT "FeedbackLike_feedbackId_fkey";
ALTER TABLE "FeedbackLike" ADD CONSTRAINT "FeedbackLike_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedbackLike" DROP CONSTRAINT "FeedbackLike_userId_fkey";
ALTER TABLE "FeedbackLike" ADD CONSTRAINT "FeedbackLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Session.userId -> Cascade
ALTER TABLE "Session" DROP CONSTRAINT "Session_userId_fkey";
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AffiliateLink.userId -> Cascade
ALTER TABLE "AffiliateLink" DROP CONSTRAINT "AffiliateLink_userId_fkey";
ALTER TABLE "AffiliateLink" ADD CONSTRAINT "AffiliateLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AffiliateLinkClick.affiliateLinkId -> Cascade
ALTER TABLE "AffiliateLinkClick" DROP CONSTRAINT "AffiliateLinkClick_affiliateLinkId_fkey";
ALTER TABLE "AffiliateLinkClick" ADD CONSTRAINT "AffiliateLinkClick_affiliateLinkId_fkey" FOREIGN KEY ("affiliateLinkId") REFERENCES "AffiliateLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Subscription.userId -> Cascade
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_userId_fkey";
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Payment.userId -> opcional + SetNull (registro financeiro com retenção legal)
ALTER TABLE "Payment" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_userId_fkey";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- SupportTicket.userId -> Cascade
ALTER TABLE "SupportTicket" DROP CONSTRAINT "SupportTicket_userId_fkey";
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ApiKey.userId -> Cascade
ALTER TABLE "ApiKey" DROP CONSTRAINT "ApiKey_userId_fkey";
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ApiKeyRequestLog.apiKeyId -> Cascade
ALTER TABLE "ApiKeyRequestLog" DROP CONSTRAINT "ApiKeyRequestLog_apiKeyId_fkey";
ALTER TABLE "ApiKeyRequestLog" ADD CONSTRAINT "ApiKeyRequestLog_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ContentTemplate.userId -> Cascade
ALTER TABLE "ContentTemplate" DROP CONSTRAINT "ContentTemplate_userId_fkey";
ALTER TABLE "ContentTemplate" ADD CONSTRAINT "ContentTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Campaign.userId / templateId / connectionId -> Cascade
ALTER TABLE "Campaign" DROP CONSTRAINT "Campaign_userId_fkey";
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Campaign" DROP CONSTRAINT "Campaign_templateId_fkey";
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ContentTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Campaign" DROP CONSTRAINT "Campaign_connectionId_fkey";
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CampaignProduct.campaignId -> Cascade (productId continua Restrict)
ALTER TABLE "CampaignProduct" DROP CONSTRAINT "CampaignProduct_campaignId_fkey";
ALTER TABLE "CampaignProduct" ADD CONSTRAINT "CampaignProduct_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- MarketplaceTag.userId -> Cascade
ALTER TABLE "MarketplaceTag" DROP CONSTRAINT "MarketplaceTag_userId_fkey";
ALTER TABLE "MarketplaceTag" ADD CONSTRAINT "MarketplaceTag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- OAuthAccount.userId -> Cascade
ALTER TABLE "OAuthAccount" DROP CONSTRAINT "OAuthAccount_userId_fkey";
ALTER TABLE "OAuthAccount" ADD CONSTRAINT "OAuthAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SocialConnection.userId -> Cascade
ALTER TABLE "SocialConnection" DROP CONSTRAINT "SocialConnection_userId_fkey";
ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SalesPost.userId -> Cascade
ALTER TABLE "SalesPost" DROP CONSTRAINT "SalesPost_userId_fkey";
ALTER TABLE "SalesPost" ADD CONSTRAINT "SalesPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SalesPostTarget.salesPostId / connectionId -> Cascade
ALTER TABLE "SalesPostTarget" DROP CONSTRAINT "SalesPostTarget_salesPostId_fkey";
ALTER TABLE "SalesPostTarget" ADD CONSTRAINT "SalesPostTarget_salesPostId_fkey" FOREIGN KEY ("salesPostId") REFERENCES "SalesPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesPostTarget" DROP CONSTRAINT "SalesPostTarget_connectionId_fkey";
ALTER TABLE "SalesPostTarget" ADD CONSTRAINT "SalesPostTarget_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
