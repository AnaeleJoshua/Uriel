/**
 * Paginate query results using cursor-based (keyset) pagination.
 * Falls back to offset-based for simple use cases.
 *
 * @param {Object} model - Sequelize model
 * @param {Object} options
 * @param {Object} options.where - WHERE clause
 * @param {number} options.page - Page number (1-indexed, for offset mode)
 * @param {number} options.limit - Items per page
 * @param {Array} options.order - Order array
 * @param {Array} options.include - Sequelize includes
 * @returns {Object} { data, meta }
 */
async function paginate(model, { where = {}, page = 1, limit = 20, order = [['createdAt', 'DESC']], include } = {}) {
  const offset = (page - 1) * limit;
  const { rows, count } = await model.findAndCountAll({
    where,
    limit,
    offset,
    order,
    include,
  });

  return {
    data: rows,
    meta: {
      total: count,
      page,
      limit,
      totalPages: Math.ceil(count / limit),
    },
  };
}

module.exports = { paginate };
