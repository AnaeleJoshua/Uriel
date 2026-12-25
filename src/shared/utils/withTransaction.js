/**
 * Runs an async operation inside a Sequelize transaction, ensuring safe rollback
 * on error only when the transaction has not already finished.
 *
 * @template T
 * @param {{ transaction: () => Promise<any> }} sequelize
 * @param {(transaction: any) => Promise<T>} work
 * @returns {Promise<T>}
 */
async function withTransaction(sequelize, work) {
  const transaction = await sequelize.transaction();
  try {
    const result = await work(transaction);
    if (!transaction.finished) {
      await transaction.commit();
    }
    return result;
  } catch (err) {
    if (!transaction.finished) {
      await transaction.rollback().catch(() => {});
    }
    throw err;
  }
}

module.exports = withTransaction;
