/**
 * Base Repository providing common CRUD operations.
 * All feature repositories should extend this class.
 */
class BaseRepository {
  /**
   * @param {import('sequelize').ModelStatic<any>} model - Sequelize model instance
   */
  constructor(model) {
    this.model = model;
  }

  async findById(id, options = {}) {
    return this.model.findByPk(id, options);
  }

  async findOne(where, options = {}) {
    return this.model.findOne({ where, ...options });
  }

  async findAll(where = {}, options = {}) {
    return this.model.findAll({ where, ...options });
  }

  async create(data, options = {}) {
    return this.model.create(data, options);
  }

  async update(id, data, options = {}) {
    const [count, rows] = await this.model.update(data, {
      where: { [this.model.primaryKeyAttribute]: id },
      returning: true,
      ...options,
    });
    return rows[0] || null;
  }

  async delete(id, options = {}) {
    return this.model.destroy({
      where: { [this.model.primaryKeyAttribute]: id },
      ...options,
    });
  }

  async count(where = {}) {
    return this.model.count({ where });
  }

  /**
   * Paginate with metadata.
   */
  async paginate({ where = {}, page = 1, limit = 20, order = [['createdAt', 'DESC']], include } = {}) {
    const offset = (page - 1) * limit;
    const { rows, count } = await this.model.findAndCountAll({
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
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        totalPages: Math.ceil(count / limit),
      },
    };
  }
}

module.exports = BaseRepository;
