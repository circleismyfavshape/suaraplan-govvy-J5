# Resident feedback and the planning desk

CloudFront serves the web app from S3 and routes API traffic through API Gateway to Lambda. Cognito handles accounts. Google OAuth is available for residents. An officer reviews the MyKad separately, and the resident completes activation with a code. Officer sessions have their own role. Lambda checks the session and role for protected requests.

Claude Haiku 5.5 on Amazon Bedrock selects a proposal from the catalogue. Haiku 4.5 is the fallback. Bedrock Guardrails checks model exchanges, and Lambda checks the map ID. The catalogue supplies the caption, PDF page and official URL. A resident can inspect the map before confirming a match.

DynamoDB holds counts and submitted feedback. The officer can search by reference. Account details stay separate from the comment. Pattern filters reduce exposure of common personal numbers and email addresses. A resident can still put identifying words into free text. Keep the scenario fictional.

The stage uses separate temporary browser sessions and displays the hosted app through a local view of those windows. Account entry takes place privately. Rehearsal uses labelled fictional data rendered in the current frontend. Only the presenter can confirm the staged send. The audience sees the officer result after the reference, statement and map agree.

[Round 1](https://github.com/circleismyfavshape/suaraplan-govvy-J5/tree/7e4e332bd4e77802b17a4946931cbfd28ef4cb2b) · [App tested](https://github.com/circleismyfavshape/suaraplan-govvy-J5/tree/9fa7fa6a12262a24114b642a56ac38f741e369eb) · [MBPJ page 114](https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=114)
