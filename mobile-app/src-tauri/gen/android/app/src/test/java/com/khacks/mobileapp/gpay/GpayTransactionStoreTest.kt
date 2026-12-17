package com.khacks.mobileapp.gpay

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class GpayTransactionStoreTest {

    @Rule
    @JvmField
    val tempFolder = TemporaryFolder()

    private fun newStoreFile(): File = File(tempFolder.root, "gpay_transactions.json")

    @Test
    fun deduplicatesRepeatedCallbacksWithReference() {
        val file = newStoreFile()
        val store = GpayTransactionStore(file)
        val parsed = ParsedGpayNotification(
            direction = GpayDirection.CREDIT,
            amountMinor = 50_000L,
            notificationTimestampMs = 1_734_400_000_000L,
            reference = "412345678901",
        )

        val first = store.upsert(parsed, notificationKey = "0|gpay|1", postTimeMs = 1_734_400_000_000L)
        val second = store.upsert(parsed, notificationKey = "0|gpay|2", postTimeMs = 1_734_400_001_000L)

        assertTrue(first.changed)
        assertFalse(second.changed)
        assertEquals(1, store.list().size)
        assertEquals(first.transaction.id, second.transaction.id)
    }

    @Test
    fun deduplicatesRepeatedCallbackWithoutReferenceUsingNotificationIdentity() {
        val file = newStoreFile()
        val store = GpayTransactionStore(file)
        val parsed = ParsedGpayNotification(
            direction = GpayDirection.DEBIT,
            amountMinor = 25_000L,
            notificationTimestampMs = 1_734_400_000_000L,
            reference = null,
        )

        val first = store.upsert(parsed, notificationKey = "0|gpay|10", postTimeMs = 1_734_400_000_000L)
        val second = store.upsert(parsed, notificationKey = "0|gpay|10", postTimeMs = 1_734_400_000_000L)

        assertTrue(first.changed)
        assertFalse(second.changed)
        assertEquals(1, store.list().size)
    }

    @Test
    fun upgradesUnreferencedNotificationInPlaceWhenReferenceArrives() {
        val file = newStoreFile()
        val store = GpayTransactionStore(file)
        val initial = ParsedGpayNotification(
            direction = GpayDirection.DEBIT,
            amountMinor = 35_000L,
            notificationTimestampMs = 1_734_400_000_000L,
            reference = null,
        )
        val updated = ParsedGpayNotification(
            direction = GpayDirection.DEBIT,
            amountMinor = 35_000L,
            notificationTimestampMs = 1_734_400_001_500L,
            reference = "423456789012",
        )

        val first = store.upsert(initial, notificationKey = "0|gpay|20", postTimeMs = 1_734_400_000_000L)
        val second = store.upsert(updated, notificationKey = "0|gpay|20", postTimeMs = 1_734_400_001_500L)

        assertTrue(first.changed)
        assertTrue(second.changed)
        assertEquals(1, store.list().size)
        assertEquals("423456789012", store.list().first().reference)
    }

    @Test
    fun keepsTwoDistinctSameAmountPaymentsSeparate() {
        val file = newStoreFile()
        val store = GpayTransactionStore(file)
        val firstPayment = ParsedGpayNotification(
            direction = GpayDirection.DEBIT,
            amountMinor = 50_000L,
            notificationTimestampMs = 1_734_400_000_000L,
            reference = null,
        )
        val secondPayment = ParsedGpayNotification(
            direction = GpayDirection.DEBIT,
            amountMinor = 50_000L,
            notificationTimestampMs = 1_734_400_060_000L,
            reference = null,
        )

        val r1 = store.upsert(firstPayment, notificationKey = "0|gpay|30", postTimeMs = 1_734_400_000_000L)
        val r2 = store.upsert(secondPayment, notificationKey = "0|gpay|31", postTimeMs = 1_734_400_060_000L)

        assertTrue(r1.changed)
        assertTrue(r2.changed)
        assertNotEquals(r1.transaction.id, r2.transaction.id)
        assertEquals(2, store.list().size)
    }

    @Test
    fun persistsAcrossStoreRestartsAndClearsCleanly() {
        val file = newStoreFile()
        val writer = GpayTransactionStore(file)
        writer.upsert(
            ParsedGpayNotification(
                direction = GpayDirection.CREDIT,
                amountMinor = 75_000L,
                notificationTimestampMs = 1_734_400_000_000L,
                reference = "498765432100",
            ),
            notificationKey = "0|gpay|40",
            postTimeMs = 1_734_400_000_000L,
        )

        val reloaded = GpayTransactionStore(file)
        val items = reloaded.list()
        assertEquals(1, items.size)
        assertEquals(75_000L, items.first().amountMinor)
        assertEquals("gpay_notification", items.first().source)
        assertEquals("498765432100", items.first().reference)

        reloaded.clear()
        val afterClear = GpayTransactionStore(file).list()
        assertTrue(afterClear.isEmpty())
    }
}
