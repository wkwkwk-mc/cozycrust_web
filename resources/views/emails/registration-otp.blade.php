<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Cozy Crust Verification Code</title>
</head>
<body style="margin:0;padding:24px;background-color:#FAF4EA;font-family:'Nunito','Segoe UI',Arial,sans-serif;color:#3A2E34;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background-color:#FFFDF8;border:2px solid #3A2E34;border-radius:16px;overflow:hidden;">
        <tr>
            <td style="background-color:#E7BD8A;border-bottom:2px solid #3A2E34;padding:18px 24px;text-align:center;">
                <h1 style="margin:0;font-size:22px;font-weight:900;color:#3A2E34;letter-spacing:-0.02em;">Cozy Crust Pizzeria</h1>
                <p style="margin:4px 0 0;font-size:12px;font-weight:700;color:#4B4756;">Maple Street Account Verification</p>
            </td>
        </tr>
        <tr>
            <td style="padding:24px;text-align:center;">
                <p style="margin:0 0 14px;font-size:14px;font-weight:700;color:#4B4756;line-height:1.5;">
                    Use the 6-digit verification code below to confirm your email address and finish creating your Cozy Crust account:
                </p>
                <div style="display:inline-block;padding:14px 28px;background-color:#FFF6DE;border:2px solid #3A2E34;border-radius:12px;font-size:30px;font-weight:900;letter-spacing:8px;color:#C0583D;">
                    {{ $otpCode }}
                </div>
                <p style="margin:16px 0 0;font-size:12px;font-weight:700;color:#A76A36;">
                    This code expires in {{ $expiresMinutes }} minutes. If you did not request this code, you can safely ignore this email.
                </p>
            </td>
        </tr>
    </table>
</body>
</html>