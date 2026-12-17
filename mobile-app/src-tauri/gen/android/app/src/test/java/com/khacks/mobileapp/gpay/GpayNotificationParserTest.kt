package com.khacks.mobileapp.gpay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class GpayNotificationParserTest {

    private val pkg = GpayNotificationParser.GPAY_INDIA_PACKAGE
    private val now = 1_734_400_000_000L

    @Test
    fun parsesIncomingCreditWithReference() {
        val parsed = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Money received",
            text = "You received ₹1,250.50 from Ramesh. UPI Ref: 412345678901",
            timestampMs = now,
        )

        assertNotNull(parsed)
        assertEquals(GpayDirection.CREDIT, parsed!!.direction)
        assertEquals(125_050L, parsed.amountMinor)
        assertEquals("INR", parsed.currency)
        assertEquals(now, parsed.notificationTimestampMs)
        assertEquals("412345678901", parsed.reference)
    }

    @Test
    fun parsesIncomingPaidYouFormatAndSingleDecimal() {
        val parsed = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Ananya",
            text = "Ananya paid you ₹99.5",
            timestampMs = now,
        )

        assertNotNull(parsed)
        assertEquals(GpayDirection.CREDIT, parsed!!.direction)
        assertEquals(9_950L, parsed.amountMinor)
        assertNull(parsed.reference)
    }

    @Test
    fun parsesIncomingCreditedWithUtr() {
        val parsed = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Bank update",
            text = "Credited Rs. 2,000.05 to your bank account (UTR: abcd12345678)",
            timestampMs = now,
        )

        assertNotNull(parsed)
        assertEquals(GpayDirection.CREDIT, parsed!!.direction)
        assertEquals(200_005L, parsed.amountMinor)
        assertEquals("ABCD12345678", parsed.reference)
    }

    @Test
    fun parsesOutgoingDebitWithTitleAndBigTextSameAmount() {
        val parsed = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Paid ₹350 to Tea Stall",
            text = "Payment successful",
            bigText = "Paid ₹350.00 to Tea Stall. UPI transaction ID: 423456789012",
            timestampMs = now,
        )

        assertNotNull(parsed)
        assertEquals(GpayDirection.DEBIT, parsed!!.direction)
        assertEquals(35_000L, parsed.amountMinor)
        assertEquals("423456789012", parsed.reference)
    }

    @Test
    fun parsesOutgoingSentAndPaymentOfFormats() {
        val sent = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Google Pay",
            text = "You sent INR 1,499.00 to Kiran",
            timestampMs = now,
        )
        assertNotNull(sent)
        assertEquals(GpayDirection.DEBIT, sent!!.direction)
        assertEquals(149_900L, sent.amountMinor)

        val paymentOf = GpayNotificationParser.parse(
            packageName = pkg,
            title = "Payment of ₹320.50 to Metro Mart successful",
            text = null,
            timestampMs = now,
        )
        assertNotNull(paymentOf)
        assertEquals(GpayDirection.DEBIT, paymentOf!!.direction)
        assertEquals(32_050L, paymentOf.amountMinor)
    }

    @Test
    fun skipsNonGpayPackageAndGroupSummaryAndOngoing() {
        assertNull(
            GpayNotificationParser.parse(
                packageName = "com.phonepe.app",
                title = "Payment",
                text = "Received ₹500 from Priya",
                timestampMs = now,
            )
        )
        assertNull(
            GpayNotificationParser.parse(
                packageName = pkg,
                title = "2 new notifications",
                text = "Received ₹500 from Priya",
                isGroupSummary = true,
                timestampMs = now,
            )
        )
        assertNull(
            GpayNotificationParser.parse(
                packageName = pkg,
                title = "Google Pay",
                text = "Paid ₹500 to Store",
                isOngoing = true,
                timestampMs = now,
            )
        )
    }

    @Test
    fun skipsRequestsPendingFailedAndPromos() {
        val ignoredMessages = listOf(
            "Priya requested ₹500 for lunch",
            "Collect request of ₹250 from Merchant",
            "Pay ₹500 to Metro Mart",
            "Approve payment of ₹1,000 for autopay mandate",
            "Payment of ₹500 to Store is pending",
            "Processing your payment of ₹300",
            "Payment of ₹500 to Store failed",
            "Transaction of ₹250 was declined",
            "Payment cancelled by user",
            "You won a scratch card! Earn up to ₹100",
            "Get ₹50 cashback when you pay ₹500",
            "Bill due on 20 Dec for ₹1,200",
        )

        for (body in ignoredMessages) {
            assertNull(
                "Expected parser to skip: $body",
                GpayNotificationParser.parse(
                    packageName = pkg,
                    title = "Google Pay",
                    text = body,
                    timestampMs = now,
                )
            )
        }
    }

    @Test
    fun skipsNonInrAndAmbiguousFormats() {
        val invalidMessages = listOf(
            "Paid $25.00 to App Store",
            "Received USD 100 from Client",
            "Google Pay ₹500",
            "Paid ₹0.00 to Store",
            "Paid ₹12.345 to Store",
            "Paid ₹500 and ₹100 to Store",
            "Paid ₹500 and received ₹500",
        )

        for (body in invalidMessages) {
            assertNull(
                "Expected parser to skip invalid/ambiguous: $body",
                GpayNotificationParser.parse(
                    packageName = pkg,
                    title = "Google Pay",
                    text = body,
                    timestampMs = now,
                )
            )
        }
    }
}
