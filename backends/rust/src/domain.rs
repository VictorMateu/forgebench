use serde::{Deserialize, Deserializer, Serialize, de::Error as _};
use uuid::Uuid;

use crate::error::ApiError;

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Active,
    Inactive,
}

#[derive(Clone, Copy, Serialize)]
#[serde(transparent)]
pub struct Quantity(u32);

impl<'de> Deserialize<'de> for Quantity {
    fn deserialize<D: Deserializer<'de>>(decoder: D) -> Result<Self, D::Error> {
        let value = f64::deserialize(decoder)?;
        if !(0.0..=1_000_000.0).contains(&value) || value.fract() != 0.0 {
            return Err(D::Error::custom("quantity must be an integer in range"));
        }
        Ok(Self(value as u32))
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Item {
    pub id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub quantity: Quantity,
    pub status: Status,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Create {
    pub name: String,
    pub description: Option<String>,
    pub quantity: Quantity,
    pub status: Status,
}

#[derive(Default)]
pub enum DescriptionPatch {
    #[default]
    Missing,
    Value(Option<String>),
}

fn optional_non_null<'de, T, D>(decoder: D) -> Result<Option<T>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    T::deserialize(decoder).map(Some)
}

fn description_patch<'de, D: Deserializer<'de>>(decoder: D) -> Result<DescriptionPatch, D::Error> {
    Option::<String>::deserialize(decoder).map(DescriptionPatch::Value)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Patch {
    #[serde(default, deserialize_with = "optional_non_null")]
    pub name: Option<String>,
    #[serde(default, deserialize_with = "description_patch")]
    pub description: DescriptionPatch,
    #[serde(default, deserialize_with = "optional_non_null")]
    pub quantity: Option<Quantity>,
    #[serde(default, deserialize_with = "optional_non_null")]
    pub status: Option<Status>,
}

fn valid_name(name: &str) -> bool {
    name.chars().count() <= 80 && name.chars().any(|c| !matches!(c, '\t'..='\r' | ' '))
}

fn valid_description(description: &str) -> bool {
    description.chars().count() <= 256
}

pub fn check_invariant(status: Status, quantity: Quantity) -> Result<(), ApiError> {
    if status == Status::Inactive && quantity.0 != 0 {
        return Err(ApiError::InvalidRequest);
    }
    Ok(())
}

impl Create {
    pub fn validate(&self) -> Result<(), ApiError> {
        if !valid_name(&self.name)
            || self
                .description
                .as_deref()
                .is_some_and(|s| !valid_description(s))
        {
            return Err(ApiError::InvalidRequest);
        }
        check_invariant(self.status, self.quantity)
    }
}

impl Patch {
    pub fn validate(&self) -> Result<(), ApiError> {
        let missing_description = matches!(self.description, DescriptionPatch::Missing);
        if self.name.is_none()
            && self.quantity.is_none()
            && self.status.is_none()
            && missing_description
        {
            return Err(ApiError::InvalidRequest);
        }
        if self.name.as_deref().is_some_and(|s| !valid_name(s)) {
            return Err(ApiError::InvalidRequest);
        }
        if let DescriptionPatch::Value(Some(s)) = &self.description
            && !valid_description(s)
        {
            return Err(ApiError::InvalidRequest);
        }
        if let (Some(status), Some(quantity)) = (self.status, self.quantity) {
            check_invariant(status, quantity)?;
        }
        Ok(())
    }
}

pub fn parse_id(raw: &str) -> Result<Uuid, ApiError> {
    let id = Uuid::parse_str(raw).map_err(|_| ApiError::InvalidId)?;
    if id.get_version_num() != 4
        || id.get_variant() != uuid::Variant::RFC4122
        || id.as_hyphenated().encode_lower(&mut Uuid::encode_buffer()) != raw
    {
        return Err(ApiError::InvalidId);
    }
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn separates_content_validation_from_deserialization() -> Result<(), serde_json::Error> {
        let item: Create =
            serde_json::from_str(r#"{"name":" ","quantity":1,"status":"inactive"}"#)?;
        assert!(item.validate().is_err());
        assert!(check_invariant(Status::Inactive, Quantity(1)).is_err());
        assert!(check_invariant(Status::Inactive, Quantity(0)).is_ok());
        Ok(())
    }

    #[test]
    fn distinguishes_patch_omission_from_null() -> Result<(), serde_json::Error> {
        let clear: Patch = serde_json::from_str(r#"{"description":null}"#)?;
        let preserve: Patch = serde_json::from_str(r#"{"quantity":0}"#)?;
        assert!(matches!(clear.description, DescriptionPatch::Value(None)));
        assert!(matches!(preserve.description, DescriptionPatch::Missing));
        assert!(serde_json::from_str::<Patch>(r#"{"quantity":null}"#).is_err());
        Ok(())
    }
}
