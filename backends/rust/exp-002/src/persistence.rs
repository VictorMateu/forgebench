use sea_orm::{
    ColumnTrait, DatabaseConnection, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect,
};

mod records {
    use sea_orm::entity::prelude::*;
    use serde::Serialize;

    #[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel, Serialize)]
    #[sea_orm(schema_name = "exp002", table_name = "records")]
    #[serde(rename_all = "camelCase")]
    pub struct Model {
        #[sea_orm(primary_key, auto_increment = false)]
        pub id: i32,
        pub group_id: i32,
        pub payload: String,
    }

    #[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
    pub enum Relation {}

    impl ActiveModelBehavior for ActiveModel {}
}

pub async fn lookup(db: &DatabaseConnection, id: i32) -> Result<Vec<records::Model>, DbErr> {
    Ok(records::Entity::find_by_id(id)
        .one(db)
        .await?
        .into_iter()
        .collect())
}

pub async fn page(
    db: &DatabaseConnection,
    group: i32,
    after: i32,
    limit: u64,
) -> Result<Vec<records::Model>, DbErr> {
    records::Entity::find()
        .filter(records::Column::GroupId.eq(group))
        .filter(records::Column::Id.gt(after))
        .order_by_asc(records::Column::Id)
        .limit(limit)
        .all(db)
        .await
}
